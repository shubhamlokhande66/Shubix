// The words of a video, in the plan's language (brand.json words.<lang>, english when that one has none): the hook on
// screen (Roman letters: FFmpeg's drawtext cannot join Devanagari) and spoken (its own script, for the voice), the
// caption, the tips and the end card; {topic} and {clips} filled in; a song's credit line when its licence wants one.
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
const one = (list, rand) => (list && list.length ? list[Math.floor(rand() * list.length)] : null);
const says = (x, k) => JSON.stringify(x ?? "").includes(`{${k}}`);
/** one of the list; with no topic known, never a line that names one */
const pick = (list, v, rand) => one(v.topic ? list : (list || []).filter((x) => !says(x, "topic")), rand);
/** a line is "text" (shown and said alike) or { screen, say } */
const parts = (line) => (line && typeof line === "object" ? { screen: line.screen, say: line.say || line.screen } : { screen: line, say: line });

/** the brand's words for a language: words.<lang>, or the old flat brand.json (hooks, captions, … at the top) */
export function wordsOf(config, lang) {
  const w = config.words || {};
  return w[lang] || w.english || Object.values(w)[0] || { hooks: config.hooks, kindHooks: config.kindHooks, captions: config.captions, tips: config.tips };
}

export function wordsFor(config, plan, { clips = 8, credit = "", rand = Math.random } = {}) {
  const v = { topic: plan.topic || "", clips }, own = wordsOf(config, plan.lang), T = plan.hook === "trend" ? config.trendWords?.[plan.lang] : null;
  // the "trend" hook: the day's researched hooks, captions and tips (the brand's end card and voice kept)
  const W = T ? { ...own, kindHooks: {}, hooks: { trend: T.hooks }, captions: { [plan.kind]: T.captions }, tips: T.tips } : own;
  // a kind with its own hooks (a video about one feature) says them; the others by the hook's style
  const line = parts(pick(W.kindHooks?.[plan.kind], v, rand) || pick(W.hooks?.[plan.hook], v, rand) || "Made with one tap");
  const hook = fill(line.screen, v).slice(0, 90), say = fill(line.say, v).slice(0, 200);
  const body = fill(pick(W.captions?.[plan.kind], v, rand) || hook, v);
  // "why-shubix" shows the brand's reasons the way "tip" shows its tips
  const tips = (pick(plan.kind === "why-shubix" && W.reasons ? W.reasons : W.tips, v, rand) || []).map((t) => fill(t, v));
  return { hook, say, voice: W.voice || "en", end: W.end || "", tips, title: hook.slice(0, 100), caption: [body, credit].filter(Boolean).join("\n") };
}

/** "13-20s" -> a length inside it, in seconds */
export function lengthOf(range, rand = Math.random) {
  if (typeof range === "number" && range > 0) return Math.round(range);   // the month plan's own length
  const m = /^(\d+)-(\d+)s$/.exec(String(range || "")); if (!m) return 15;
  const a = +m[1], b = +m[2]; return Math.round(a + rand() * (b - a));
}
