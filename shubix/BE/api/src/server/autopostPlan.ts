import crypto from "node:crypto";
import { z } from "zod";
import { mainDb } from "./core/db";
import { NotFoundError, ValidationFailed } from "./core/errors";
import { getAutopostState, putAutopostState } from "./autopostJobs";
import { getAutopostSettings } from "./autopostRunner";
import { SERIES, nextPart } from "./autopostStory";
import { askAiJson } from "./autopostWords";

/**
 * Autopost's month plan: the AI plans every posting time of a month (what kind of video, its idea and hook, its language
 * and length, why), 15 days before the month starts, so the owner has time to read it, change any day (in words: the AI
 * rewrites that day) and approve it. Once approved, the box follows it: each video is made the day before it is posted
 * (never the whole month at once), posted at its time unless the owner skips it (a new one is made for that time) or
 * asks for a change (a new one is made from the comment). The owner's comments are kept as lessons: every later plan,
 * script and caption is told them, so the same mistake is not made again.
 */

const IST = 330 * 60_000, DAY = 86_400_000;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const PLAN_KINDS = ["reel", "before-after", "app-demo", "copy-style", "tip", "why-shubix", "story", "series", "comedy", "podcast", "motion"] as const;
const KIND_WHAT: Record<string, string> = {
  reel: "a finished Reel Shubix made in one tap from clips and a song (shows the result)",
  "before-after": "raw clips first, then the Reel Shubix made from them",
  "app-demo": "a screen recording of the Shubix app making a Reel",
  "copy-style": "Copy a Reel: an earlier Reel's style put on other clips",
  tip: "Reel editing tips shown over a Reel Shubix made",
  "why-shubix": "reasons to use Shubix shown over a Reel it made",
  story: "a narrated story with moving pictures that is a PROMO of Shubix: a relatable Indian person's real problem, Shubix as the turn, an emotional or funny payoff; 35 - 90 s",
  series: "the next part of the running series (Mahabharat, then Ramayan, Chanakya, Shivaji Maharaj), always in order; 45 s - 3 min",
  comedy: "a 3D animated cartoon comedy skit with two characters and voices (everyday Indian situations); 30 - 90 s",
  podcast: "a podcast clip: one host at a studio microphone says one strong idea to the viewer (money, career, habits, a true fact), trending yellow key-word captions; 30 - 60 s",
  motion: "a Canva-style motion-graphics video: bold animated text cards (big words, numbers, labels, lists) on a moving gradient with a lively voice; facts, tips, AI and tech, or Shubix's features; 20 - 45 s",
};

const Item = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):(00|30)$/),
  kind: z.enum(PLAN_KINDS),
  lang: z.enum(["hindi", "hinglish", "marathi", "english"]),
  idea: z.string().trim().min(3).max(400),
  hook: z.string().trim().max(120),
  topic: z.string().trim().max(60),
  seconds: z.number().int().min(10).max(300),
  why: z.string().trim().max(300),
});
const PlanAnswer = z.object({ summary: z.string().trim().max(1200), items: z.array(Item).min(1).max(130) });
/** script: the owner's own words for this day's video (Admin → Month plan → Use my own script): kept as written, the AI
 * splits it into scenes and designs the video (autopostStory.ts StoryIn.script) */
export type PlanItem = z.output<typeof Item> & { id: string; change?: string; edited?: boolean; script?: string };
interface PlanDoc { _id: string; brand: string; month: string; status: "draft" | "approved"; summary: string; items: PlanItem[]; createdAt: Date; approvedAt?: Date; model?: string }
interface Lesson { _id: string; brand: string; text: string; jobId?: string; at: Date }

const plans = async () => (await mainDb()).collection<PlanDoc>("autopost_plans");
const lessonsCol = async () => (await mainDb()).collection<Lesson>("autopost_lessons");
const ist = (t = Date.now()) => new Date(t + IST);
export const monthOf = (t = Date.now()) => ist(t).toISOString().slice(0, 7);
export const nextMonth = (m: string) => { const [y, mm] = m.split("-").map(Number); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`; };
const daysIn = (m: string) => { const [y, mm] = m.split("-").map(Number); return new Date(Date.UTC(y, mm, 0)).getUTCDate(); };
/** the instant a day's time is in India */
export const atIst = (day: string, time: string) => Date.parse(`${day}T${time}:00.000Z`) - IST;

// ------------------------------------------------------------------ lessons (the owner's comments)
export async function addLesson(brand: string, text: string, jobId?: string) {
  const t = text.trim().slice(0, 1000);
  if (t) await (await lessonsCol()).insertOne({ _id: crypto.randomUUID(), brand, text: t, jobId, at: new Date() });
}
export async function lessons(brand: string, n = 30) {
  return (await (await lessonsCol()).find({ brand }).sort({ at: -1 }).limit(n).toArray()).map((l) => ({ id: l._id, text: l.text, at: l.at.getTime(), jobId: l.jobId }));
}
export async function deleteLesson(brand: string, id: string) { await (await lessonsCol()).deleteOne({ _id: id, brand }); return { ok: true }; }
/** the lessons as a prompt paragraph ("" when none) */
export async function lessonsText(brand: string) {
  const l = await lessons(brand, 30).catch(() => []);
  return l.length ? `The owner's corrections on earlier videos (lessons: never make these mistakes again, apply them to this video too):\n${l.map((x) => `- ${x.text}`).join("\n")}\n` : "";
}

// ------------------------------------------------------------------ the plan
/** what worked: each kind's posts and their mean score (a day's views against the brand's usual) */
async function results(brand: string) {
  const { state } = await getAutopostState(brand), by: Record<string, { n: number; s: number }> = {};
  for (const p of state.posts) {
    // a posted video's entry is gone once posted: its post keeps the kind (autopostJobs.ts withoutJobs)
    const j = state.jobs.find((x) => x.jobId === p.jobId), k = String(j?.plan?.kind || (p as { kind?: string }).kind || ""); if (!k || typeof p.score !== "number") continue;
    by[k] = by[k] || { n: 0, s: 0 }; by[k].n++; by[k].s += p.score;
  }
  return Object.entries(by).map(([k, v]) => `${k}: ${v.n} posts, score ${(v.s / v.n).toFixed(2)}`).join("; ") || "no numbers yet (new account)";
}

function planPrompt(month: string, slots: { day: string; time: string }[], ctx: { results: string; series: string; lessons: string; recent: string[]; ask?: string }) {
  return `You plan one month of daily short videos for the Shubix pages (Instagram, Facebook, YouTube) to grow followers, views and app users fast.
Shubix (shubix.in) is a free Indian app and website that makes Reels and Story videos by itself, with Indian voices. Every video promotes Shubix (made with it, follow for more); the app videos show it directly.

Month: ${month}. Plan EXACTLY these ${slots.length} videos, one per line below, in this order (day, India time):
${slots.map((s) => `${s.day} ${s.time}`).join("\n")}

Kinds you can use:
${Object.entries(KIND_WHAT).map(([k, w]) => `- ${k}: ${w}`).join("\n")}

Rules:
- A mix that keeps people coming back, in every 7 days: the series 3 times (every other day, one part each time, in order), 3-4 stories, 3 comedy skits, 1-2 podcasts, 2 motion-graphics videos (one of them about a Shubix feature), 3-4 app videos (reel, before-after, app-demo, copy-style, tip, why-shubix: they bring app users). Never the same kind twice in a row.
- THE BAR for every story, comedy, podcast and series idea (the owner found the plan's stories average, 2026-12-03): a stranger must stop scrolling in 2 seconds and watch to the end. Each idea names something SPECIFIC and gripping and says its payoff:
  - story (the owner, 2026-12-03: every story is an ad for the app, a GOOD story, never just any story): a short ad film the way the best Indian brand story-ads are made: ONE relatable person with a specific problem (a sweet-shop owner whose Diwali posts get no views; a bride's sister who must make the wedding Reel before the guests leave; a teacher who wants her lesson heard in Marathi), the low moment, then Shubix as the turn (the real feature that solves it: Beat Reel, Photo Reel, Vlog captions and AI dub, Match a Reel's style), and an emotional or funny payoff or twist written in the idea. Fictional people; no numbers of views or money. NEVER a story Shubix is not part of, and never a feature list.
  - comedy: the most-liked Indian AI comedy Reels now are 3D animated skits where animals or kids play Indian everyday roles (a snake family whose son became an IPS officer, a kid cop in a jail): a fresh situation, a punchline nobody guesses from the first line, written in the idea. Never the obvious joke.
  - podcast: one bold, surprising, useful claim (money, career, habits, a true fact) a viewer would save and share, with the line that proves it.
  - series: each part must end on a cliffhanger written in the idea; tell the story's big moments, skip slow background.
- Use India's calendar for ${month}: festivals, holidays, cricket, exams, seasons, weddings; plan the fitting video on the right day.
- Lengths (seconds): app videos 20-60; comedy 25-60; podcast 30-60; motion 20-45; story 35-90 (short and gripping wins); series 60-90. Facebook takes up to 90 s and YouTube Shorts up to 180 s: longer ones go to Instagram and YouTube only.
- Languages: mostly hindi or hinglish, marathi about one in five, english rarely.
- idea: what exactly this video is (the story or the skit in one or two sentences, the app video's angle); different every day, never a repeat of these earlier titles: ${JSON.stringify(ctx.recent).slice(0, 2000)}
- hook: the line for its first 2 seconds. topic: for app videos one of travel, friends, food, gym, wedding, city night, beach, festival, dance, nature; else a short word. why: why this video on this day (in a few words).
What worked so far: ${ctx.results}
The series: ${ctx.series}
${ctx.lessons}${ctx.ask ? `The owner asks: ${ctx.ask}\n` : ""}summary: 3-6 lines on the month's plan (the series' parts, the big days, the mix), for the owner.
Answer only with the JSON asked for.`;
}

const IdeaReview = z.object({ ideas: z.array(z.object({ n: z.number().int().min(0), score: z.number().min(0).max(10), idea: z.string().trim().max(400), hook: z.string().trim().max(120) })).max(130) });
/** every story, comedy, podcast and series idea scored as a strict editor would; one under 8 is replaced by the editor's
 * stronger one (the owner found the plan's stories average, 2026-12-03). Kept as planned when the check fails. */
export async function improveIdeas(items: { kind: string; idea: string; hook: string; lang: string }[]) {
  const told = items.map((it, n) => ({ n, ...it })).filter((it) => ["story", "comedy", "podcast", "series", "motion"].includes(it.kind));
  if (!told.length) return 0;
  try {
    const { data } = await askAiJson(`You are the strictest editor of viral Indian Reels. Score each idea 0-10: would a stranger stop scrolling in 2 seconds and watch to the end? 7 is average; 8+ only for ideas as strong as the most-watched Reels (a story: a short Shubix ad film as moving or funny as the best Indian brand story-ads, a relatable person's specific problem with Shubix's real feature as the turn: a story Shubix is not the turn of scores 3 or less, whatever else it is; a fresh 3D comedy situation with a punchline nobody guesses; a bold useful podcast claim; a series part ending on a cliffhanger). Generic moral stories and obvious jokes score 5 or less.
For each idea under 8, write a much stronger one of the same kind and language (series: the same part and events, sharper, with its cliffhanger) and its hook (the first 2 seconds); for 8 and above, repeat the idea and hook unchanged. True stories must be true.
The ideas: ${JSON.stringify(told.map(({ n, kind, lang, idea, hook }) => ({ n, kind, lang, idea, hook }))).slice(0, 20000)}
Answer only with the JSON asked for.`, IdeaReview, "plan_ideas", 600_000, { effort: "medium" });
    let changed = 0;
    for (const r of data.ideas) { const it = items[r.n]; if (it && r.score < 8 && r.idea && told.some((t) => t.n === r.n)) { it.idea = r.idea; if (r.hook) it.hook = r.hook; changed++; } }
    return changed;
  } catch { return 0; }
}

/** the posting times of a month from a given day on (Admin → Autopost's times) */
async function slotsOf(month: string, fromDay?: string) {
  const { times } = await getAutopostSettings(), out: { day: string; time: string }[] = [];
  for (let d = 1; d <= daysIn(month); d++) { const day = `${month}-${String(d).padStart(2, "0")}`; if (fromDay && day < fromDay) continue; for (const time of times) out.push({ day, time }); }
  return out;
}

async function seriesNow(brand: string) {
  const out: string[] = [];
  for (const [id, s] of Object.entries(SERIES)) { const n = await nextPart(brand, id).catch(() => 1); out.push(`${s.name}: next part ${Math.min(n, s.parts)} of ${s.parts}${n > s.parts ? " (finished)" : ""}`); }
  return out.join("; ");
}

/** a month's plan written by the AI (a draft: the owner approves it); the current month is planned from tomorrow on */
export async function makePlan(brand: string, month: string, ask?: string) {
  if (!MONTH.test(month)) throw new ValidationFailed("A month like 2026-12.", { code: "PLAN_MONTH" });
  const have = await (await plans()).findOne({ _id: `${brand}:${month}` });
  if (have?.status === "approved") throw new ValidationFailed("This month's plan is approved: change its days one by one.", { code: "PLAN_APPROVED" });
  const tomorrow = ist(Date.now() + DAY).toISOString().slice(0, 10), slots = await slotsOf(month, month === monthOf() ? tomorrow : undefined);
  if (!slots.length) throw new ValidationFailed("No days left in this month to plan.", { code: "PLAN_EMPTY" });
  const { state } = await getAutopostState(brand);
  const ctx = { results: await results(brand), series: await seriesNow(brand), lessons: await lessonsText(brand), recent: state.jobs.filter((j) => j.title).slice(-30).map((j) => String(j.title)), ask };
  const { data, model } = await askAiJson(planPrompt(month, slots, ctx), PlanAnswer, "month_plan", 600_000, { effort: "medium" });
  await improveIdeas(data.items);
  // each time gets the AI's item for it (its order); a time it left out gets the nearest one's kind, so none is empty
  const items: PlanItem[] = slots.map((s, i) => {
    const a = data.items.find((x) => x.day === s.day && x.time === s.time) ?? data.items[Math.min(i, data.items.length - 1)];
    return { ...a, day: s.day, time: s.time, id: crypto.randomUUID().slice(0, 8) };
  });
  const doc: PlanDoc = { _id: `${brand}:${month}`, brand, month, status: "draft", summary: data.summary, items, createdAt: new Date(), model };
  await (await plans()).replaceOne({ _id: doc._id }, doc, { upsert: true });
  return view(doc);
}

const view = (d: PlanDoc | null) => d && ({ month: d.month, status: d.status, summary: d.summary, items: d.items, createdAt: d.createdAt.getTime(), approvedAt: d.approvedAt?.getTime() ?? null });
export async function getPlan(brand: string, month: string) { return view(await (await plans()).findOne({ _id: `${brand}:${month}` })); }

export const ItemChange = z.object({
  /** in words: the AI rewrites the day */
  ask: z.string().trim().max(600).optional(),
  /** or set by hand */
  kind: z.enum(PLAN_KINDS).optional(), lang: z.enum(["hindi", "hinglish", "marathi", "english"]).optional(),
  idea: z.string().trim().min(3).max(400).optional(), hook: z.string().trim().max(120).optional(), seconds: z.number().int().min(10).max(300).optional(),
  /** the owner's own script for the day ("" takes it away) */
  script: z.string().trim().max(6000).optional(),
});
/** one day of the plan changed (in words by the AI, or by hand); an approved plan stays approved */
export async function changeItem(brand: string, month: string, id: string, c: z.infer<typeof ItemChange>) {
  const col = await plans(), d = await col.findOne({ _id: `${brand}:${month}` });
  const i = d?.items.findIndex((x) => x.id === id) ?? -1;
  if (!d || i < 0) throw new NotFoundError("Not in the plan.", { code: "PLAN_ITEM" });
  let it = { ...d.items[i] };
  if (c.ask) {
    const { data } = await askAiJson(`You plan daily Shubix videos. Rewrite this ONE planned video as the owner asks, keeping its day and time.
The kinds: ${Object.entries(KIND_WHAT).map(([k, w]) => `${k}: ${w}`).join("; ")}
${await lessonsText(brand)}The video: ${JSON.stringify(it)}
The owner asks: ${c.ask}
Answer only with the JSON asked for.`, Item, "plan_item");
    it = { ...it, ...data, day: it.day, time: it.time, change: c.ask, edited: true };
    await addLesson(brand, `In the month plan the owner asked: ${c.ask}`);
  }
  for (const k of ["kind", "lang", "idea", "hook", "seconds"] as const) if (c[k] !== undefined) { (it as Record<string, unknown>)[k] = c[k]; it.edited = true; }
  if (c.script !== undefined) { if (c.script) it.script = c.script; else delete it.script; it.edited = true; }
  d.items[i] = it;
  await col.updateOne({ _id: d._id }, { $set: { items: d.items } });
  return it;
}

/** Admin → Month plan → Make ideas stronger: the coming days' story, comedy, podcast and series ideas checked again
 * and the weak ones rewritten (a draft or an approved plan; a day the owner changed is kept as they set it) */
export async function improvePlan(brand: string, month: string) {
  const col = await plans(), d = await col.findOne({ _id: `${brand}:${month}` });
  if (!d) throw new NotFoundError("No plan for this month yet.", { code: "PLAN_NONE" });
  const tomorrow = ist(Date.now() + DAY).toISOString().slice(0, 10), open = d.items.filter((x) => x.day >= tomorrow && !x.edited);
  const changed = await improveIdeas(open);
  await col.updateOne({ _id: d._id }, { $set: { items: d.items } });
  return { plan: view(d), changed };
}

export async function approvePlan(brand: string, month: string) {
  const r = await (await plans()).findOneAndUpdate({ _id: `${brand}:${month}` }, { $set: { status: "approved", approvedAt: new Date() } }, { returnDocument: "after" });
  if (!r) throw new NotFoundError("No plan for this month yet.", { code: "PLAN_NONE" });
  return view(r);
}

/** Admin → Month plan → Make it now to see: one day's video made at once (draft or approved plan) and kept in Videos
 * waiting for approval (never posted by itself). Its id is the one the box gives that day's video (run.mjs
 * addPlanned), so when the plan is approved later this video is that day's video and is not made again. */
export async function previewItem(brand: string, month: string, id: string) {
  const d = await (await plans()).findOne({ _id: `${brand}:${month}` }), it = d?.items.find((x) => x.id === id);
  if (!it) throw new NotFoundError("Not in the plan.", { code: "PLAN_ITEM" });
  const postAt = atIst(it.day, it.time);
  if (postAt <= Date.now()) throw new ValidationFailed("This day's time has passed.", { code: "PLAN_PAST" });
  const jobId = `${it.day}-${String(it.id).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)}`;
  for (let i = 0; i < 5; i++) {
    const { version, state } = await getAutopostState(brand), have = state.jobs.find((j) => j.jobId === jobId);
    if (have && have.status !== "failed") throw new ValidationFailed(have.videoUrl ? "This day's video is made: see Videos." : "This day's video is being made.", { code: "PLAN_MADE" });
    const job = { jobId, status: "remake", createdAt: Date.now(), postAt, why: { plan: it.why || "the month plan" }, remakeNote: "A preview of the month plan's day",
      plan: { kind: it.kind, lang: it.lang, topic: "", idea: it.idea, planHook: it.hook, seconds: it.seconds, hour: it.time, fromPlan: true, preview: true, hook: "result-first", ...(it.script ? { script: it.script } : {}) } };
    try { await putAutopostState(brand, { version, state: { ...state, jobs: [...state.jobs.filter((j) => j.jobId !== jobId), job] } as never }); return { jobId }; }
    catch (e) { if ((e as { code?: string }).code !== "STATE_CHANGED") throw e; }
  }
  throw new ValidationFailed("Busy: try again.", { code: "STATE_BUSY" });
}

/** For the box: the approved plan's videos of one day (India); [] when that month has no approved plan */
export async function planDay(brand: string, day: string) {
  const d = await (await plans()).findOne({ _id: `${brand}:${day.slice(0, 7)}`, status: "approved" });
  return (d?.items ?? []).filter((x) => x.day === day).map((x) => ({ ...x, postAt: atIst(x.day, x.time) }));
}

/** the next month's plan drafted when it is 15 days or less away and none is there (the box asks every morning) */
export async function ensureNextPlan(brand: string) {
  const m = nextMonth(monthOf()), [y, mm] = m.split("-").map(Number), start = Date.UTC(y, mm - 1, 1) - IST;
  if (start - Date.now() > 15 * DAY) return { made: false, month: m, why: "more than 15 days away" };
  if (await (await plans()).findOne({ _id: `${brand}:${m}` })) return { made: false, month: m, why: "already there" };
  await makePlan(brand, m);
  return { made: true, month: m };
}

export const PlanIn = z.object({ month: z.string().regex(MONTH), ask: z.string().trim().max(600).optional() });
