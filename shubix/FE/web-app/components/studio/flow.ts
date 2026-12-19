/** Fast Studio's Create flow (UI/ design "After Clip Music Reel", phones and computers), on top of the engine's steps:
 *
 * Computers: one page. The header (back, "Music Reel", the four steps Music · Clips · AI Edit · Preview & Export), then
 *   1 Choose Music, 2 Add Your Clips, 3 AI Edit in a column, and the Reel Preview with Generate Reel beside them.
 * Phones: one screen at a time: the intro (the first time), choose music, add clips (Adjust music from there), then
 *   the finished Reel ("Your Reel is ready", the editor's tools in a row, Export).
 * The song and the clips are read behind the page (each clip's card says how it goes). Generate opens the one popup.
 *
 * The engine makes the edit by itself as soon as there is a song and clips; the flow keeps that edit behind the
 * Analysing screen until Generate (computers) or Next (phones) is pressed, then hands the page to the editor views
 * (views.ts). A saved Reel that is opened again and Story → Reel skip the flow; Copy a Reel (/create/copy) first asks for
 * the Reel to copy. Everything here shows,
 * hides or forwards to the engine's own controls (ids from markup.ts); the progress comes from tasks.ts events. */

import type { TaskEvent } from "./tasks";
import { tx } from "./i18n";
import { needsSignIn, signInHere } from "../../lib/returnTo";

type Kind = "music" | "talk" | "photo" | "copy";
type Step = "intro" | "choose" | "adjust" | "clips" | "analyse";

// eyebrow + title: the computer's heading (the 2026 mockups); intro: the phone's first screen
const KINDS: Record<Kind, { eyebrow: string; title: string; sub: string; intro: string; checks: string[]; icon: string }> = {
  music: { eyebrow: "Beat Reel", title: "Your clips, cut on the beat", sub: "Turn your clips into a stunning Reel with beats and Shubix edits.", intro: "Create a Beat Reel", checks: ["Add your own song", "Add your videos or photos", "Shubix edits on the beat", "Preview, make changes and export"], icon: "music" },
  talk: { eyebrow: "Talking Reel", title: "Talk. We'll make it pop.", sub: "Your talking video, pauses cut, captions added, music under the voice.", intro: "Create a Talking Reel", checks: ["Add your talking video", "Pauses cut, captions added", "Soft music under the voice", "Preview, make changes and export"], icon: "voice" },
  photo: { eyebrow: "Photo Reel", title: "Your photos, moving to the music", sub: "Your photos, moving to the music, cut on the beat.", intro: "Create a Photo Reel", checks: ["Add your own song", "Add your photos", "Shubix moves them on the beat", "Preview, make changes and export"], icon: "image" },
  copy: { eyebrow: "Copy a Reel", title: "Love a Reel? Make yours exactly like it.", sub: "Match a Reel you like: its cuts, texts and look on your clips.", intro: "Match a Reel's Style", checks: ["Pick the Reel to match (its song comes with it)", "Add your clips", "Shubix matches its cuts and look", "Preview, make changes and export"], icon: "copy" },
};
const ORDER: Record<"music" | "talk", Step[]> = { music: ["intro", "choose", "clips", "analyse"], talk: ["intro", "clips", "analyse"] };
// which engine task moves which line of the AI checklist (data-t in markup.ts)
const LINE_OF: Record<string, string> = { clips: "clips", beats: "beats", ai: "ai" };
// the breadcrumb's name for each step (phones walk them one by one; computers see Music, Clips and Shubix Edit at once)
const STEP_NAME: Record<Step, string> = { intro: "Start", choose: "Music", adjust: "Adjust Music", clips: "Clips", analyse: "Shubix Edit" };
// what the browser keeps for each screen of the flow (history.state.fflow): Back and Forward walk the screens
type Mark = { step: Step; revealed: boolean; tool: string; n: number };
// the engine's work the Reel waits for (the song, the beat check, reading the clips, the AI director): Next (phones) and
// Generate Reel (computers) stay off until all of it is done, so what opens is the finished Reel
const WAIT = new Set(["song", "beats", "clips", "photos", "ai"]);

export function initFlow(root: HTMLElement): () => void {
  const ac = new AbortController(), sig = { signal: ac.signal };
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>("#" + id)!;
  const q = new URLSearchParams(location.search);
  // a saved Reel, a Story or a picked template opens in the editor as before
  // (a Reel left in the steps, ?p=…&step=clips: its steps again, the engine fills in what it had)
  // Manual edit (from=manual): the clips go straight on the timeline, never through the steps
  let revealed = (q.has("p") && !q.has("step")) || location.pathname === "/create/story" || q.get("from") === "manual";
  // a saved Reel being opened: "Opening your Reel…" from the first paint (the engine takes it away once it is back)
  if (q.has("p")) root.classList.add("opening");
  let step: Step = q.has("p") && (["choose", "adjust", "clips"] as string[]).includes(q.get("step") ?? "") ? (q.get("step") as Step) : "intro";
  // a moment cut out in Clips from a Video (/create/talking?from=clips): straight to its clip (FastStudio puts it in)
  // The video was already added in Vlog / Talking video: "Add Your Clips" is not shown again (it looked like being asked to
  // upload once more, 2026-11-27); "Getting your Reel ready" covers it until Make Reel's popup takes over, or the clips
  // could not be used (no voice, nothing handed over: the clips screen with its message)
  let handoff = q.get("from") === "clips" && location.pathname === "/create/talking";
  if (handoff) { step = "clips"; root.classList.add("fhandoff"); }
  const endHandoff = () => { if (!handoff) return; handoff = false; root.classList.remove("fhandoff"); };
  if (handoff) {
    const end = () => { if (handoff) { endHandoff(); apply(); } };
    setTimeout(end, 120_000);   // never for ever
    root.addEventListener("studio-handoff-end", end, { once: true });
  }
  let kind: Kind = "music";
  let pct = 0;
  // Copy a Reel: the Reel being copied (its file, for its song) and whether its song is still to come (below)
  let refFile: File | null = null, refName = "", autoSong = false, songFollows = false;
  const lines = new Map<string, "now" | "ok">();
  const working = new Set<string>(); // the WAIT tasks running right now
  let checking = false, wantGen = false, aiLater = false; // Generate pressed: the popup shows what is left, and it goes on by itself
  // back from signing in (?go=1): Generate is pressed by itself once the saved Reel is read again; signInOk: the account
  // check before Generate is done
  // go=1, or ask=1 (back from Pricing, its link or the browser's Back): Make Reel's popup again once the Reel is back
  // askBack: nothing was chosen for this Reel yet (the edit made while reading was saved with it): the popup, not that edit
  // (kept on the page's root until used: a second start of this flow on the same page, React's development double start,
  // found the address already cleaned, so the popup never came and the loader stayed, 2026-11-28 on localhost)
  let askBack = (q.get("ask") === "1" && q.has("p")) || root.dataset.askBack === "1";
  let autoGo = q.get("go") === "1" || askBack || root.dataset.autoGo === "1", signInOk = false;
  if (askBack) root.dataset.askBack = "1";
  if (autoGo) root.dataset.autoGo = "1";
  // ✕ on Make Reel's popup (or off to Pricing): nothing was chosen, so the preview waits for the choice and does not show
  // the edit made while reading (it looked as if the Reel was made, 2026-11-28)
  let choiceWait = askBack;   // (back from Pricing: nothing chosen yet either)
  // Shubix makes the Reel by itself: once the song and the clips are read (and the edit is made behind the screen), a
  // short countdown, then Generate as if pressed (Shubix AI's price, sign-in and the other questions still come). A tap
  // anywhere in the studio during it waits: the creator is adding or changing something, and presses Generate when done.
  const AUTO_MS = 4000;
  let autoAt = 0, autoOff = false, autoTick: ReturnType<typeof setInterval> | null = null;
  const autoStop = (off: boolean) => { autoAt = 0; if (autoTick) { clearInterval(autoTick); autoTick = null; } if (off) autoOff = true; };
  if (autoGo) { const u = new URL(location.href); u.searchParams.delete("go"); history.replaceState(history.state, "", u); }
  let lengthTouched = false;
  const phone = () => window.matchMedia("(max-width: 1023px)").matches;
  // how many screens of this flow the browser has before this one (0: the page as it was opened)
  let depth = (history.state as { fflow?: Mark } | null)?.fflow?.n ?? 0;   // (a reload keeps its place in the walk)
  // the phone app's hidden studio (/engine) keeps its own address: a reload there (the phone restarting the page) must
  // open the engine again, never the Create flow or the editor (the app would stop working)
  const inEngine = location.pathname === "/engine";
  // whether someone is signed in, asked as the page opens (the server may need 20-30 s to wake): Generate is then at once.
  // (checking, above: Generate pressed while it is still being asked; its button shows a spinner, never a silent wait)
  // signInNeed: known to be signed out, so Make Reel opens sign-in at once (no question first)
  let signInNeed = false;
  if (!inEngine) void needsSignIn().then((need) => { if (!need) signInOk = true; else signInNeed = true; }).catch(() => {});
  // (not once the page is leaving for Pricing: its address is the saved Reel's for the browser's Back, data-leaving)
  const setAddress = (url: string) => { if (!inEngine && !root.dataset.leaving) history.replaceState(history.state, "", url); };
  // a tool open on the phones' Reel (Edit Options) is a screen of its own too: Back closes it
  let toolMarked = "";
  const mark = (push: boolean) => {
    if (push) depth++;
    const fflow: Mark = { step, revealed, tool: toolMarked, n: depth };
    const st = { ...(history.state ?? {}), fflow };
    if (push) history.pushState(st, "");
    else history.replaceState(st, "");
  };

  const has = (c: string) => root.classList.contains(c);
  const done = (id: string) => $(id).classList.contains("done");
  const made = () => has("made") || !$("s3").classList.contains("locked");
  const chosen = () => has("c1");
  const songOk = () => done("s1") || has("talkmode") || $("s1st").textContent?.startsWith("No song");
  const clipsOk = () => done("s2");
  // Shubix's line under the clips ends in "…" while it works (scoring the clips, the pace, planning the shots, the mixes)
  // Shubix AI still working on the Reel (the studio's own state; its status line can end in "…" when it is only cut short)
  const aiWork = () => (root as unknown as { __studio?: { work?: { ai?: boolean; dir?: boolean; pace?: boolean; aiWait?: boolean } } }).__studio?.work;
  const aiWorking = () => { const w = aiWork(); return !!w && (!!w.ai || !!w.dir || !!w.pace || !!w.aiWait); };   // (aiWait: agreed to, its plan not here yet, also between its steps)
  const aiRunning = () => { const w = aiWork(); return !!w && (!!w.ai || !!w.dir || !!w.pace); };   // a step of it is running right now
  type Live = { rvFresh?: () => void; aiRetry?: () => boolean; aiKick?: () => void; previewReady?: (ms?: number) => Promise<void>; aiStalled?: () => void; aiPrice?: () => { on: boolean; cost: number; balance: number | null; low: boolean }; askLow?: () => Promise<unknown>; askShort?: () => Promise<"go" | "stop" | "again">; upsell?: () => Promise<string>; account?: () => Promise<void>; changeGate?: () => Promise<string>; keepOldReel?: () => void; saveNow?: () => Promise<string>; askNotDone?: () => Promise<"" | "go" | "stay">; cancelled?: () => { song: boolean; clips: boolean }; guard?: (on: boolean) => void; stopPreview?: () => void };
  const live = () => (root as unknown as { __studio?: Live }).__studio;
  const stopped = () => live()?.cancelled?.() ?? { song: false, clips: false };
  let aiRunNo = 0;   // the wait for the Reel that the popup's Cancel ended
  const shubixBusy = () => { const a = $("aistat"); return !a.hidden && /…$/.test(a.textContent ?? ""); };
  const order = () => ORDER[has("talkmode") || (!chosen() && urlKind() === "talk") ? "talk" : "music"];   // (/create/talking: no song step, also before the studio has put it in talking)

  // the kind in the address (/create/music|talking|photo|copy): the flow is open from the first paint, before the engine
  // has picked that kind (it does a moment later, once it has started)
  const urlKind = (): Kind | null => ({ music: "music", talking: "talk", photo: "photo", copy: "copy" } as Record<string, Kind>)[location.pathname.split("/")[2] ?? ""] ?? null;
  const readKind = (): Kind => {
    if (!chosen() && urlKind()) return urlKind()!;
    // Copy a Reel stays Copy a Reel once a song is chosen, also before the Reel to copy is picked
    if (urlKind() === "copy" && !has("talkmode") && !has("photomode")) return "copy";
    if (has("talkmode")) return "talk";
    if ($("copycard").getAttribute("aria-pressed") === "true") return "copy";
    if (has("photomode")) return "photo";
    return "music";
  };

  // the flow's places: the clips' own sound (from the Music panel) under the clips; the format in the preview card
  const pvbox = root.querySelector<HTMLElement>(".pvbox")!;
  const lenParts = ["lenrow", "fitw", "fitnote"].map((id) => ({ el: $(id), parent: $(id).parentElement!, next: $(id).nextElementSibling }));
  const homes = { snd: $("clipsnd").parentElement!, sndNext: $("clipsnd").nextElementSibling, asp: $("aspect").closest(".row")!, pv: pvbox.parentElement!, pvNext: pvbox.nextElementSibling };
  const place = (on: boolean) => {
    // phones: the Reel's length and "Match the Reel to my clips" are asked on the clips screen (they were only behind Adjust
    // music, which adding a song skips); on Adjust music, and on computers, they are in their own place
    const ask = on && phone() && step === "clips" && !has("talkmode") && (!!songOk() || working.has("song") || working.has("refsong"));
    if (ask) { for (const x of lenParts) if (x.el.parentElement !== $("flenslot")) $("flenslot").append(x.el); }
    else if ($("flenslot").childElementCount) for (const x of [...lenParts].reverse()) x.parent.insertBefore(x.el, x.next);
    setFlag($("flenbox"), "hidden", !ask);
    setFlag($("flenwait"), "hidden", !ask || (!!songOk() && !$("lenrow").hidden));
    setFlag($("flenslot"), "hidden", !ask || $("lenrow").hidden);
    if (on) {
      if ($("clipsnd").parentElement !== $("fsndslot")) $("fsndslot").append($("clipsnd"));
      // (the format is chosen in the editor: no Reel format beside the steps on computers either, 2026-11-28)
      if ($("aspect").parentElement === $("faspslot")) homes.asp.append($("aspect"));
      // the made Reel plays in the preview card (the engine's own canvas and play button, moved here until Generate)
      // no Reel preview beside the steps any more (2026-11-28, the owner): the edit made while the clips are read looked like a
      // finished Reel before anything was chosen; the Reel is seen once Generate Reel opens it
      const inCard = false;
      if (inCard && pvbox.parentElement !== $("fprevbox")) $("fprevbox").append(pvbox);
      if (!inCard && pvbox.parentElement === $("fprevbox")) homes.pv.insertBefore(pvbox, homes.pvNext);
    } else {
      if (pvbox.parentElement === $("fprevbox")) homes.pv.insertBefore(pvbox, homes.pvNext);
      if ($("clipsnd").parentElement === $("fsndslot")) homes.snd.insertBefore($("clipsnd"), homes.sndNext);
      if ($("aspect").parentElement === $("faspslot")) homes.asp.append($("aspect"));
    }
  };

  // every write only when it changes something: a write is a DOM mutation even with the same value, and the flow (and
  // views.ts) watch the DOM, so an unchanged write would wake them again and again (a busy page)
  const setText = (el: Element, t: string) => { t = tx(t); if (el.textContent !== t) el.textContent = t; }; // the admin's wording (i18n.ts)
  const setAttr = (el: Element, k: string, v: string) => { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
  const setFlag = (el: HTMLElement & { disabled?: boolean }, k: "hidden" | "disabled", v: boolean) => { if (el[k] !== v) el[k] = v; };
  const setClass = (el: Element, c: string, on: boolean) => { if (el.classList.contains(c) !== on) el.classList.toggle(c, on); };
  // the steps in the flow's head: at = the one you are on
  const steps = (at: number) => root.querySelectorAll<HTMLElement>("#fsteps li").forEach((li) => { const f = +li.dataset.f!; setAttr(li, "data-s", f === at ? "on" : f < at ? "ok" : "no"); setText(li.querySelector("i")!, f < at ? "✓" : String(f)); });
  const setData = (el: HTMLElement, k: string, v: string) => { if (el.dataset[k] !== v) el.dataset[k] = v; };
  /** Each kind starts as it is meant: a Music Reel and a Photo Reel mute the clips' own sound under the song, a Talking
   * Reel keeps only the voices (Videos or Photos follow the kind: photomode). Only changed when it differs. */
  const defaults = (k: Kind) => {
    const want = k === "talk" ? "voices" : "mute";
    const b = root.querySelector<HTMLButtonElement>(`#csnd [data-c="${want}"]`);
    if (b && b.getAttribute("aria-pressed") !== "true") b.click();
  };
  // Shubix Edit's lines say what Shubix has done: nothing until Generate has started it
  let aiGo = false, openWait = false;   // openWait: Generate pressed, the Reel opens when Shubix is done (not after Back)
  // Make Reel's steps running now (the popup stays open while they do), and the wait for the song and clips
  let going = 0, waitIdle = 0, waitTimer: ReturnType<typeof setInterval> | undefined;
  ac.signal.addEventListener("abort", () => clearInterval(waitTimer));
  const paintAi = () => {
    const make = made() && !aiWorking();
    for (const li of root.querySelectorAll<HTMLElement>(".faiList li[data-t]")) { // (not the export's list: its own progress ticks it)
      const t = li.dataset.t!;
      // the last line (the edit itself) runs once the song and clips are in; every line is done once the Reel is made
      const st = !aiGo ? "" : make ? "ok" : t === "make" ? "now" : (lines.get(t) ?? "");
      setClass(li, "now", st === "now");
      setClass(li, "ok", st === "ok");
    }
    const all = [...root.querySelectorAll(".fanList li:not(#fexplist li)")], ok = all.filter((l) => l.classList.contains("ok")).length;
    const p = make ? 100 : Math.max(pct, Math.round((ok / all.length) * 100));
    setText($("fanpct"), p + "%");
    const off = String(326.7 * (1 - p / 100));
    if ($("fanring").style.strokeDashoffset !== off) $("fanring").style.strokeDashoffset = off;
  };

  // the breadcrumb (phones and computers): Home › the kind of Reel › the screen (› the open tool on phones)
  let crumbKey = "";
  const crumbs = (on: boolean) => {
    const tool = root.dataset.tool ?? "";
    const toolName = tool && has("fpost") ? root.querySelector(`.tool[data-tool="${tool}"] span`)?.textContent ?? "" : "";
    const flowKind = chosen() || !!urlKind();
    const k = flowKind ? KINDS[readKind()].title : "";
    const cur = !songOk() ? "choose" : !clipsOk() ? "clips" : "analyse";
    const items: [string, string][] = [["Home", "home"]];   // [name, what it opens]
    if (!flowKind && q.has("p")) items.push(["My Reels", "reels"]);
    if (k) items.push([k, on ? "start" : "flow"]);
    const here = step === "clips" && has("photomode") ? "Photos" : STEP_NAME[phone() ? step : (cur as Step)];
    if (on) items.push([readKind() === "copy" && !has("pickown") && (here === "Music" || here === "Start") ? "Reel to match" : here, ""]);
    else if (revealed || has("made")) items.push(["Your Reel", toolName ? "reel" : ""]);
    if (!on && toolName) items.push([toolName, ""]);
    const key = items.map((x) => x.join(":")).join("|");
    if (key === crumbKey) return;
    crumbKey = key;
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    $("fcrumbs").innerHTML = "<ol>" + items.map(([t, to], i) => {
      const last = i === items.length - 1;
      if (last) return `<li><span aria-current="page">${esc(t)}</span></li>`;
      if (to === "home") return `<li><a href="/">${esc(t)}</a></li>`;
      if (to === "reels") return `<li><a href="/reels">${esc(t)}</a></li>`;
      return `<li><button type="button" data-crumb="${to}">${esc(t)}</button></li>`;
    }).join("") + "</ol>";
  };

  /* Computers: one section open at a time. Music first, Clips minimised; once the song and its beat check are done, Music
   * minimises with a green tick (its song's name on it) and the page goes on to Clips. A section's head opens it again. */
  let sectionsOn = false, openSec: "s1" | "s2" | "fai" | null = null, songWas = false, clipsWas = false, songTimer: ReturnType<typeof setTimeout> | undefined, clipsTimer: ReturnType<typeof setTimeout> | undefined;
  const clipsDoneNow = () => clipsOk() && !stopped().clips && !working.has("clips") && !working.has("photos");
  const openSection = (id: "s1" | "s2" | "fai") => { openSec = id; apply(); setTimeout(() => $(id).scrollIntoView({ behavior: "smooth", block: "start" }), 60); };
  const songDoneNow = () => !!songOk() && !stopped().song && !working.has("song") && !working.has("beats") && !working.has("refsong");
  const toClips = () => openSection("s2");
  const sections = (on: boolean) => {
    const desk = on && !phone(), songDone = songDoneNow();
    // the Reel opens: the editor hides these sections again (it keeps them folded; its own tools can still open one)
    if (sectionsOn && !desk && revealed) for (const id of ["s1", "s2"]) { setClass($(id), "folded", true); setAttr($(id).querySelector(".sh")!, "aria-expanded", "false"); }
    sectionsOn = desk;
    if (desk && openSec === null) { openSec = songDone ? "s2" : "s1"; songWas = songDone; }
    // (the new Beat Sync screens, components/beat, class "bnew": they go on only on their own Next, or to the clips of a Reel opened again)
    if (desk && songDone && !songWas && !songTimer && (!has("bnew") || step === "clips")) songTimer = setTimeout(() => { songTimer = undefined; if (songDoneNow() && !songWas) { songWas = true; toClips(); } }, 700);   // (the beat check may start right after the song; a timer already waiting is not started again: apply() runs many times a second while clips are read, and each one put it off, so Music never folded: QA 2026-11-18)
    if (!songDone) { clearTimeout(songTimer); songTimer = undefined; if (desk && songWas) openSec = "s1"; songWas = false; }
    // the clips done: they minimise too and the page goes on to Shubix Edit
    const clipsDone = clipsDoneNow();
    if (desk && clipsDone && !clipsWas && !clipsTimer && !has("bnew")) { clipsTimer = setTimeout(() => { clipsTimer = undefined; if (clipsDoneNow() && !clipsWas) { clipsWas = true; if (songDoneNow()) openSection("fai"); else apply(); } }, 700); }
    if (!clipsDone) { clearTimeout(clipsTimer); clipsTimer = undefined; if (desk && clipsWas) openSec = songDone ? "s2" : "s1"; clipsWas = false; }
    for (const id of ["s1", "s2"] as const) {
      const s = $(id), head = s.querySelector<HTMLElement>(".sh")!, num = head.firstElementChild as HTMLElement, fold = desk && openSec !== id, tick = desk && done(id) && (id !== "s1" || songDone);
      setClass(s, "ffold", fold);
      if (desk) { setClass(s, "folded", false); setAttr(head, "aria-expanded", String(!fold)); }
      setText(num, tick ? "✓" : id === "s1" ? "1" : "2");
      setClass(num, "bg-success!", tick); setClass(num, "text-white", tick);
      if (fold && tick && id === "s1") setText(head.querySelector<HTMLElement>(".fsh")!, ($("mname").textContent ?? "").replace(/\.[^.]+$/, ""));
    }
  };
  // the one popup: quiet before Make Reel, held open from Make Reel until the Reel opens. Also when the flow is closed (the
  // Reel made and open): it returned before this, the popup kept "Getting your Reel ready" over the editor for ever
  // (2026-11-11)
  const syncPopup = () => {
    // no popup until Generate: the work goes on behind the page
    const quiet = !revealed && !aiGo && !wantGen && !inEngine && !handoff ? "1" : "";   // (a video handed over from Vlog / Talking video: its reading shows at once)
    // from Make Reel to the editor the popup stays open, also between two steps with nothing running (it closed there, and
    // Make Reel had to be pressed again)
    // (only while Make Reel is really on its way: aiGo stays on after the editor opened and Back, and held it for ever)
    const hold = (wantGen || going > 0 || handoff) && !revealed && !inEngine ? "1" : "";
    if ((root.dataset.fquiet ?? "") !== quiet || (root.dataset.fhold ?? "") !== hold) { root.dataset.fquiet = quiet; root.dataset.fhold = hold; root.dispatchEvent(new Event("studio-quiet")); }
  };
  // leaving the finished Reel (Back to the clips, the song…): its preview stops, the song does not play on under another screen
  let wasRevealed = revealed;
  // the studio's code is still coming: Add your song and the clips' box open the picker at once, what was picked is kept in
  // its box (a spinner there) and read the moment the studio is ready; the recent songs wait with a loader
  const starting = () => !inEngine && !live();
  if (starting()) {
    root.classList.add("starting");
    let n: string | null = null; try { n = localStorage.getItem("shubix-songs"); } catch { /* private mode */ }
    if (n !== "0") $("rwait").hidden = false;
  }
  // Get songs: where to find one (Admin → Songs → Song sites), each in a new tab; the song is then added with Add your
  // song from the person's own device (Shubix downloads nothing). Here, not in the studio's code: it works at once
  {
    const box = $("songsites"), shut = () => { box.hidden = true; ($("mget") as HTMLElement).focus({ preventScroll: true }); };
    const log = (msg: string, data: object) => { try { (window as unknown as { __shubixReelLog?: (s: string, m: string, d: object, l: string) => void }).__shubixReelLog?.("songs", msg, data, "info"); } catch { /* no log */ } };
    // the places, from Admin → Songs → Song sites (GET /api/song-sites); their names and notes are the administrator's
    type Site = { id: string; name: string; note: string; url: string; free: boolean };
    let got: Promise<void> | null = null;
    const load = () => got ??= fetch("/api/song-sites").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j: { sites?: Site[] }) => {
      const list = $("songsitelist"), sites = (j.sites ?? []).filter((x) => /^https:\/\//.test(x.url));
      list.replaceChildren(...sites.map((x) => {
        const a = document.createElement("a"), head = document.createElement("span"), name = document.createElement("span"), tag = document.createElement("small"), note = document.createElement("small");
        a.className = "grid gap-0.5 rounded-2xl border border-line bg-surface-2 px-4 py-3 no-underline transition-[background-color,border-color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-accent hover:bg-accent/10 hover:shadow-[0_8px_24px_-12px_var(--accent)] focus-visible:border-accent focus-visible:bg-accent/10 focus-visible:outline-none";
        a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.dataset.site = x.id;
        head.className = "flex items-center gap-2 font-semibold text-ink"; name.textContent = x.name;
        tag.className = "rounded-[8px] px-2 py-0.5 text-[11px] " + (x.free ? "bg-accent/15 text-accent" : "bg-line text-muted");
        tag.textContent = x.free ? "Free to use" : "Trending";
        note.className = "text-[12.5px] leading-snug text-muted"; note.textContent = x.note;
        head.append(name, tag); a.append(head); if (x.note) a.append(note);
        return a;
      }));
      if (!sites.length) list.textContent = "No places to get songs yet.";
    }).catch(() => { got = null; $("songsitelist").textContent = "Could not load the list. Check your connection and try again."; });
    // Shubix songs (Admin → Songs, each with its licence): listed first, each heard here and used in one tap (as a song
    // from the phone); the places to get songs stay under them. None yet: only the places (board 29's "Shubix songs")
    type Lib = { id: string; name: string; artist: string; licence: string; dur: number; url: string };
    let libGot: Promise<void> | null = null, hear: HTMLAudioElement | null = null, hearing = "";
    const hush = () => { hear?.pause(); hearing = ""; $("songlib").querySelectorAll("[data-hear]").forEach((b) => { b.textContent = "▶"; b.setAttribute("aria-label", "Listen"); }); };
    const libLoad = () => libGot ??= fetch("/api/songs").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j: { songs?: Lib[] }) => {
      const list = $("songlib"), songs = j.songs ?? [];
      list.hidden = !songs.length; $("songsitesmore").hidden = !songs.length;
      $("songsitesh").textContent = songs.length ? "Shubix songs" : "Get songs";
      const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
      list.replaceChildren(...songs.map((x) => {
        const row = document.createElement("div"), play = document.createElement("button"), txt = document.createElement("span"), name = document.createElement("b"), sub = document.createElement("small"), use = document.createElement("button");
        row.className = "flex items-center gap-3 rounded-2xl border border-line bg-surface-2 px-3 py-2.5";
        play.type = "button"; play.dataset.hear = x.id; play.textContent = "▶"; play.setAttribute("aria-label", "Listen");
        play.className = "grid size-9 flex-none place-items-center rounded-full bg-accent/15 text-[13px] text-accent";
        txt.className = "grid min-w-0 flex-1"; name.className = "truncate text-[14px] text-ink"; name.textContent = x.name + (x.artist ? " · " + x.artist : "");
        sub.className = "truncate text-[12px] text-muted"; sub.textContent = `${mmss(x.dur || 0)} · ${x.licence}`;
        use.type = "button"; use.dataset.use = x.id; use.textContent = "Use";
        use.className = "h-9 flex-none rounded-[12px] bg-accent px-4 text-[13px] font-bold text-on-accent disabled:opacity-60";
        play.addEventListener("click", () => {
          if (hearing === x.id) { hush(); return; }
          hush(); hear ??= new Audio(); hear.src = x.url; void hear.play().catch(() => hush()); hearing = x.id; play.textContent = "❚❚"; play.setAttribute("aria-label", "Stop");
          hear.onended = hush;
        });
        use.addEventListener("click", async () => {
          const st = live() as unknown as { useLibSong?: (s: Lib) => Promise<void> } | undefined; if (!st?.useLibSong) return;
          hush(); use.disabled = true; use.textContent = "Adding…"; log("Shubix song used: " + x.id, { song: x.id });
          try { await st.useLibSong(x); shut(); }
          catch { use.textContent = "Try again"; use.disabled = false; return; }
          use.textContent = "Use"; use.disabled = false;
        });
        txt.append(name, sub); row.append(play, txt, use);
        return row;
      }));
    }).catch(() => { libGot = null; });
    $("mget").addEventListener("click", () => { void libLoad(); }, sig);
    $("songsitesx").addEventListener("click", hush, sig);
    box.addEventListener("click", (e) => { if (e.target === box) hush(); }, sig);
    $("mget").addEventListener("click", () => { box.hidden = false; void load().then(() => box.querySelector<HTMLElement>("a")?.focus({ preventScroll: true })); log("Get songs opened", {}); }, sig);
    $("songsitesx").addEventListener("click", shut, sig);
    box.addEventListener("click", (e) => {
      if (e.target === box) return shut();
      const a = (e.target as HTMLElement).closest?.("a[data-site]") as HTMLAnchorElement | null;
      if (a) { log("Song site: " + a.dataset.site, { site: a.dataset.site }); setTimeout(() => { box.hidden = true; }, 300); }
    }, sig);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden) shut(); }, sig);
  }
  const early = new Set<HTMLInputElement>(), boxOf = (id: string) => $(id === "mfile" ? "mpick" : "dropzone");
  root.addEventListener("click", (e) => {
    const b = starting() && (e.target as HTMLElement).closest("#mpick,#dropzone");
    if (b) $(b.id === "mpick" ? "mfile" : "vfile").click();
  }, sig);
  // (window, before steps.ts's own capture on the root: that one would feed files to a studio that is not there yet)
  window.addEventListener("change", (e) => {
    const f = e.target;
    if (!starting() || !(f instanceof HTMLInputElement) || (f.id !== "mfile" && f.id !== "vfile") || !root.contains(f) || !f.files?.length) return;
    e.stopImmediatePropagation();
    early.add(f);
    boxOf(f.id).classList.add("busy");
    if (f.id === "mfile") $("rwait").hidden = true;   // one loader at a time
  }, { capture: true, ...sig });
  root.addEventListener("studio-ready", () => {
    root.classList.remove("starting"); apply();
    for (const f of early) { boxOf(f.id).classList.remove("busy"); if (live()) f.dispatchEvent(new Event("change", { bubbles: true })); }
    early.clear();
  }, sig);
  const apply = () => {
    // the handed-over video is being made (Make Reel's popup), made, or cannot be (no voice): the cover goes
    if (handoff && (wantGen || aiGo || revealed || !!root.dataset.nomake)) endHandoff();
    if (wasRevealed && !revealed) live()?.stopPreview?.();
    wasRevealed = revealed;
    live()?.guard?.(!revealed);   // the popup's Cancel, while the Reel is being made
    const on = (chosen() || !!urlKind()) && !revealed;
    setClass(root, "fopen", on);
    setFlag($("fhead"), "hidden", !on);
    // phones, once the Reel is made: "Your Reel is Ready!" (the editor under the flow's head, step 4), and its
    // tools as "Edit Options" (screens 6 and 7 of the design)
    const post = !on && revealed && made() && phone();
    setClass(root, "fpost", post);
    if (post) {
      setText($("fptitle"), root.dataset.tool ? "Edit Options" : "");
      steps(4);
    }
    crumbs(on);
    if (!on) { sections(false); setFlag($("fintro"), "hidden", true); setFlag($("s1"), "hidden", false); setFlag($("s2"), "hidden", false); if (root.hasAttribute("data-fstep")) root.removeAttribute("data-fstep"); place(false); syncPopup(); return; }
    const k = readKind();
    if (k !== kind || !$("ftitle").dataset.k) {
      kind = k;
      const K = KINDS[k];
      $("ftitle").dataset.k = k;
      setText($("feyebrow"), K.eyebrow);
      setText($("ftitle"), K.title);
      root.dataset.fkind = k; // which "How it works" shows under the flow (markup.ts FABOUT)
      setText($("fsub"), K.sub);
      setText($("fintroh"), K.intro);
      setText($("fintrop"), K.sub);
      root.querySelectorAll("#fintrol li").forEach((li, i) => { const svg = li.querySelector("svg"); li.textContent = K.checks[i] ?? ""; if (svg) li.prepend(svg); });
      $("fintroic").innerHTML = root.querySelector(`#kind [data-k="${k === "talk" ? "talk" : "music"}"] svg`)?.outerHTML ?? "";
      if (k === "photo") $("fintroic").innerHTML = $("photokind").querySelector("svg")!.outerHTML;
      if (k === "copy") $("fintroic").innerHTML = $("copycard").querySelector("svg")!.outerHTML;
      setText($("fgot"), k === "copy" ? "Pick the Reel to match" : "Let's Start");
      if (!order().includes(step) && step !== "adjust") step = "intro";
      // the intro the first time only (Copy a Reel: its first button picks the Reel)
      if (step === "intro" && k !== "copy") { try { if (localStorage.getItem("create-intro-seen")) step = order()[1]; else localStorage.setItem("create-intro-seen", "1"); } catch { /* private mode: the intro */ } }
      defaults(k);
      // each kind at its own address (/create/music, /create/talking, /create/photo); the same page, no reload
      const slug = { music: "music", talk: "talking", photo: "photo", copy: "copy" }[k];
      if (slug && location.pathname !== `/create/${slug}`) setAddress(`/create/${slug}${location.search}${location.hash}`);
    }
    setData(root, "fstep", step);
    setFlag($("fintro"), "hidden", step !== "intro");
    // the cards: all on computers, one screen at a time on phones
    setFlag($("s1"), "hidden", phone() && step !== "choose" && step !== "adjust");
    setFlag($("s2"), "hidden", phone() && step !== "clips");
    setData(root, "fkind", kind);
    // the step in the address (/create/music?step=clips): each screen of the flow has its own; a made Reel moves to /create/edit?p=…
    // (back in the steps from a made Reel, whose address is the editor's: the steps' own address again, /create/music?step=…)
    if (!revealed) {
      const u = new URL(location.href), want = step === "intro" ? "" : step, slug = { music: "music", talk: "talking", photo: "photo", copy: "copy" }[k];
      let moved = false;
      if (slug && /^\/(editor|create\/edit)$/.test(u.pathname)) { u.pathname = `/create/${slug}`; u.searchParams.delete("p"); u.searchParams.delete("session"); moved = true; }
      if ((u.searchParams.get("step") ?? "") !== want) { if (want) u.searchParams.set("step", want); else u.searchParams.delete("step"); moved = true; }
      if (u.searchParams.has("ask")) { u.searchParams.delete("ask"); moved = true; }   // (asked once: a reload does not ask again)
      if (moved) setAddress(u.pathname + u.search + u.hash);
    }
    setClass(root, "flive", true); for (const id of ["fhead", "fintro"]) setClass($(id), "invisible", false); // the kind's own words are in: the flow can be seen
    // the music card's title: choosing on computers and the phones' first screen, adjusting on the second
    const adj = phone() && step === "adjust", copy = kind === "copy";
    // Copy a Reel: the song is the copied Reel's ("Different song?" in the Reel to copy box opens the picker: .pickown)
    const own = has("pickown");
    setText($("s1").querySelector("h2")!, adj ? "Adjust Music" : copy && !own ? "Music" : "Add your song");
    setText($("s1").querySelector(".fsh")!, adj ? "Trim or select the best part of the song" : copy && !own ? "The song of the Reel you match" : "Add a song or sound from your device");
    setFlag($("frefother"), "hidden", own);
    setText($("fsteps").querySelector('li[data-f="1"] span')!, copy && !own ? "Reel" : "Music");
    // the phones' head names the screen (the intro and Analysing have their own big titles)
    // Adjust Music (phones): the chosen song in a row at the top
    if (adj) { setText($("fsongn"), ($("mname").textContent ?? "").replace(/\.[^.]+$/, "")); setText($("fsongd"), "Song · " + ($("mdur").textContent ?? "")); }
    setText($("fptitle"), { intro: "", choose: copy && !own ? "Music" : "Add your song", adjust: "Adjust Music", clips: has("photomode") ? "Add Your Photos" : "Add Your Clips", analyse: "" }[step]);
    place(true);
    sections(on);
    // the new Beat Sync screens read the open section (components/beat/studioSnapshot.ts)
    if (openSec && root.dataset.fsec !== openSec) root.dataset.fsec = openSec;
    // the header's steps: Music · Clips · AI Edit · Preview & Export
    const cur = !songDoneNow() ? 1 : !clipsDoneNow() ? 2 : 3;
    const mob = { intro: 1, choose: 1, adjust: 1, clips: 2, analyse: 3 }[step];
    const at = phone() ? mob : cur;
    steps(at);
    // clips: Videos / Photos
    const ftNow = has("photomode") ? "photos" : has("mixmode") ? "mix" : "videos";
    root.querySelectorAll<HTMLButtonElement>("#ftabs button").forEach((b) => setAttr(b, "aria-pressed", String(b.dataset.ft === ftNow)));
    setFlag($("ftabs"), "hidden", has("talkmode") || kind === "copy");
    // Next on the clips step, Generate in the preview card: on once the clips are in and the Reel is made, with nothing
    // still being read or decided (a spinner in the button meanwhile)
    const ready = clipsOk() && !!songOk();
    // nothing can be made from these clips (a talking Reel without a voice): no endless spinner, the reason instead
    const stop = !made() && working.size === 0 ? root.dataset.nomake ?? "" : "";
    // Copy a Reel: the copied Reel's song may still be coming while the clips are in (Next waits for it, spinning)
    const songComing = working.has("refsong") || working.has("song");
    const busy = (ready || (clipsOk() && songComing)) && !stop && (working.size > 0 || aiRunning() || !made());
    // nothing goes forward while the song or the clips are being worked on, or without both. After a Cancel it only offers to continue
    const paused = (stopped().song || songOk()) && (stopped().clips || clipsOk()) && (stopped().song || stopped().clips);
    // every button forward says what it waits for while it is off (phones: Next on each screen; computers: Generate)
    const reading = !stopped().clips && (working.has("clips") || working.has("photos") || (!!$("qinfo").textContent && !clipsOk()));
    // on as soon as the clips are chosen: what is still being read is shown in the popup after the press
    const goes = (clipsOk() || reading) && (!!songOk() || songComing);
    setFlag($<HTMLButtonElement>("fclipsnext"), "disabled", (!clipsOk() && !stopped().clips && !reading) || !!stop || wantGen || checking);
    const missing = stopped().clips ? "" : !clipsOk() ? (reading ? (working.has("photos") ? "Preparing your photos…" : "Reading your clips…") : has("photomode") ? "Add your photos to continue" : "Add your clips to continue")
      : !songOk() && !songComing ? "Add your song first" : "";
    setText($("fclipsnt"), checking ? "Getting ready…" : stop || (goes ? "Make Reel" : missing || "Make Reel"));
    // Music (phones): Next only with a song ready (or "use my clips' own sound"), a spinner while it is read
    const songBusy = working.has("song") || working.has("refsong");   // (the beat check is waited for at the clips)
    for (const [b, t] of [["fchnext", "fchnt"], ["fadjnext", "fadjnt"]] as const) {
      setFlag($<HTMLButtonElement>(b), "disabled", !songOk() && !stopped().song && !songBusy);
      setText($(t), !songOk() && !stopped().song && !songBusy ? "Add your song to continue" : b === "fadjnext" ? "Done" : "Next");
    }
    setFlag($("fadjust"), "hidden", has("talkmode") || (!songOk() && !songBusy));
    // Shubix AI's price and the balance, on the screen before Generate (pressing it is the answer)
    const price = live()?.aiPrice?.();
    const priced = !price?.on ? "" : !price.cost ? "Shubix AI: included in your plan" : price.balance === null ? `Shubix AI: ${price.cost} credits` : `Shubix AI: ${price.cost} credits · You have ${price.balance}`;
    for (const id of ["fcredit", "fcredit2"]) { setText($(id), priced); setFlag($(id), "hidden", !priced || !goes); }
    const left = !price?.on || !price.cost || price.low ? "" : price.balance === null ? `Shubix AI: ${price.cost} credits` : `Shubix AI: ${price.cost} credits · ${Math.max(0, price.balance - price.cost)} left after`;
    if ((root.dataset.fcredit ?? "") !== left) root.dataset.fcredit = left;
    setFlag($<HTMLButtonElement>("fgen"), "disabled", (!ready && !paused && !goes) || wantGen || checking);
    setAttr($("fclipsnext"), "aria-busy", String(wantGen || checking));
    setAttr($("fgen"), "aria-busy", String(wantGen || checking));
    // a real spinner in the button while it works ("Getting ready…", "Making your Reel…")
    for (const id of ["fgen", "fclipsnext"]) { const sp = $(id).querySelector(".fspin"); if (sp) setClass(sp as HTMLElement, "hidden", !(wantGen || checking)); }
    setText($("fgent"), checking ? "Getting ready…" : paused ? "Continue analysis" : wantGen ? "Making your Reel…" : ready || goes ? "Make my Reel" : stopped().song ? missing || "Make my Reel" : (!songOk() && !songComing && (kind !== "copy" || has("pickown")) ? "Add your song first" : missing || "Generate Reel"));
    const aiDone = aiGo && made() && !aiWorking();
    setText($("freadyt"), aiDone ? "Your Reel is ready!" : aiGo ? "Shubix is editing your Reel…" : "Ready to create your Reel!");
    setText($("freadys"), aiDone ? (openWait ? "Opening your Reel…" : "Press Make my Reel to open it again.") : aiGo ? "Every clip, every beat: it takes a moment." : ready ? "Press Generate Reel to start Shubix." : copy && !refName && !songOk() ? "Pick the Reel to match, then add your clips."
      : copy && songComing ? "Taking the song from the Reel you match…" : !songOk() ? "Add your song, then your clips." : "Add your clips, then press Generate.");
    setText($("fprevnote"), aiDone ? "Your Reel is ready" : choiceWait ? "Waiting for your choice: press Make my Reel" : "Your Reel appears here");
    setClass($("fprevbox"), "ready", made() && !choiceWait);
    paintAi();
    // the phones' analysing screen: the Reel opens once it is made
    if (step === "analyse" && made() && !aiWorking()) { revealed = true; mark(false); setTimeout(apply, 350); }   // Back from the Reel: the clips
    // Generate was pressed while the song or clips were being read: on by itself when they are done; a Cancel ends the wait
    if (wantGen) {
      if (stopped().song || stopped().clips || !!stop || (!reading && !songComing && !goes)) wantGen = false;
      else if (ready && !busy && working.size === 0 && !aiLater) { aiLater = true; setTimeout(() => { aiLater = false; wantGen = false; const g = $<HTMLButtonElement>("fgen"); g.disabled = false; g.click(); }, 0); }
    }
    if (autoGo && ready && !busy && working.size === 0 && !has("opening")) { autoGo = false; delete root.dataset.autoGo; delete root.dataset.askBack; root.classList.remove("askwait"); setTimeout(() => { const g = $<HTMLButtonElement>("fgen"); g.disabled = false; g.click(); }, 0); }
    // Stop pressed in the popup: the Reel is not made by itself after it (a clip removed then, the rest read, counted down
    // and opened the popup again: QA 2026-11-18); Generate makes it
    if (!autoOff && (stopped().song || stopped().clips)) autoStop(true);
    const autoCan = !autoOff && !autoGo && !wantGen && !checking && ready && !busy && working.size === 0 && !has("opening") && !revealed && !inEngine && !made()
      && (!phone() || has("talkmode"));   // phones: the length is chosen there, Make Reel is pressed (the countdown is not even seen on a phone). A Reel made is never made again by itself (it counted down in the editor)
    if (autoCan && !autoAt) {
      autoAt = Date.now() + AUTO_MS;
      autoTick = setInterval(() => {
        if (!autoAt) return;
        // the button the creator would press: Generate (computers), Make Reel on the clips screen (phones)
        if (Date.now() >= autoAt) { autoStop(true); const g = [$<HTMLButtonElement>("fclipsnext"), $<HTMLButtonElement>("fgen")].find((x) => x.offsetParent !== null) ?? $<HTMLButtonElement>("fgen"); g.disabled = false; g.click(); apply(); return; }
        apply();
      }, 250);
    } else if (autoAt && !autoCan) autoStop(false);
    if (autoAt) setText($("freadys"), `Shubix makes your Reel in ${Math.max(1, Math.ceil((autoAt - Date.now()) / 1000))} s… Tap anywhere to wait.`);
    // waiting for the song and clips with nothing running for 20 s: on to Shubix if the Reel is made, else said; never a
    // popup open for ever
    if (wantGen && !waitTimer) waitTimer = setInterval(() => {
      waitIdle = working.size > 0 || aiRunning() ? 0 : waitIdle + 1;
      if (wantGen && waitIdle < 20) return;
      clearInterval(waitTimer); waitTimer = undefined;
      if (!wantGen) return;
      wantGen = false; apply();
      if (made()) { const g = $<HTMLButtonElement>("fgen"); g.disabled = false; g.click(); }
      else window.dispatchEvent(new CustomEvent("shubix-toast", { detail: { kind: "error", text: tx("Your Reel could not be made from these clips. Press Make Reel to try again.") } }));
    }, 1000);
    if (!wantGen) waitIdle = 0;
    syncPopup();
  };

  const go = (s: Step, push = true) => {
    const moved = s !== step || revealed;
    step = s;
    if (revealed) revealed = false;
    if (moved) mark(push);
    apply();
    if (phone()) window.scrollTo({ top: 0, behavior: "smooth" });   // (computers: all on one page, the page stays where it is)
  };
  const next = () => {
    const o = order(), i = o.indexOf(step);
    if ((step === "choose" || step === "adjust") && stopped().song) { void live()?.askNotDone?.(); return; }
    const songWay = working.has("song") || working.has("refsong");
    if ((step === "choose" || step === "adjust") && !songOk() && !songWay) return;   // (its Next is off: a click that slipped through)
    if ((step === "choose" || step === "adjust") && !phone()) return toClips();   // computers: all on one page
    if (step === "adjust") return go("clips");
    if (step === "clips" && !songOk() && !songWay) { if (kind === "copy") root.classList.add("pickown"); return go("choose"); } // no song yet (Match a Reel's Style: its Reel had none)
    if (step === "clips") { $<HTMLButtonElement>("fgen").disabled = false; $("fgen").click(); return; }   // as Generate: Shubix AI's question first
    if (i >= 0 && i < o.length - 1) go(o[i + 1]);
  };
  const closeTool = () => root.querySelector<HTMLButtonElement>(`.tool[data-tool="${root.dataset.tool}"]`)?.click();
  const back = () => {
    if (has("fpost") && root.dataset.tool && !toolMarked) return closeTool(); // Edit Options → back to the Reel
    if (has("fpost") && has("editing") && !root.dataset.tool) $("feditdone").click(); // the timeline: one Back leaves it and goes on to the clips (not first to the Reel's review)
    // computers: the steps are the sections of one page, one open at a time; Back opens the one before (Shubix Edit, Clips,
    // Music), and leaves only from Music. It left the studio from Clips, the song with it (QA 2026-11-18)
    if (sectionsOn && !revealed && !has("fpost") && openSec && openSec !== "s1") return openSection(openSec === "fai" ? "s2" : "s1");
    if (depth > 0) { history.back(); return; } // the screen before, as the browser's own Back does
    // opened part way (no screen before it in this visit): the screen before takes this entry's place. A new entry here would
    // be "the screen before" for the next Back, and Back would go round between two screens
    // the Reel → back to the clips (computers too: their editor has no "fpost", and a Reel opened from My Reels or "Pick up"
    // left Shubix for the page before it, another site, QA 2026-11-28)
    if (revealed && (has("fpost") || made())) return go("clips", false);
    const o = order(), i = o.indexOf(step);
    if (phone() && i > 0) return go(o[i - 1], false);
    // the page before: only when it was Shubix's own (the studio's Back never leaves for another site)
    let ours = false;
    try {
      ours = !!document.referrer && new URL(document.referrer).origin === location.origin;
      // reached inside Shubix without a page load (My Reels → the editor): the page first loaded was not the studio's
      const first = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.name;
      if (first && !/^\/(create|editor)(\/|$)/.test(new URL(first).pathname)) ours = true;
    } catch { /* no referrer */ }
    if (ours && history.length > 1) history.back();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- plain DOM code, leaving the studio is a full load
    else location.href = "/";
  };

  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    // Copy a Reel: its first button picks the Reel to copy (the phone's file picker opens from this tap); the song is next
    if (t.closest("[data-fnext]") && step === "intro" && kind === "copy" && !refName) { e.preventDefault(); pickRef(); return; }
    const nextBtn = t.closest<HTMLElement>("[data-fnext]");
    if (nextBtn && !phone() && nextBtn.closest("#s1")) {   // computers: Music's Next goes on to Clips, where it is on this page
      e.preventDefault();
      if (stopped().song) void live()?.askNotDone?.(); else if (songOk() || working.has("song") || working.has("refsong")) toClips();
      return;
    }
    if (nextBtn && !phone() && nextBtn.closest("#s2")) { e.preventDefault(); if (!songOk() && !stopped().song && !working.has("song") && !working.has("refsong")) openSection("s1"); else { $<HTMLButtonElement>("fgen").disabled = false; $("fgen").click(); } return; }
    if (nextBtn) { e.preventDefault(); next(); return; }
    if (t.closest("#frefpick")) { pickRef(); return; }
    if (t.closest("#frefsong")) { refSong(); return; }
    // a different song: the Choose Music panel opens (phones: its screen), the copied Reel's song is not put on
    if (t.closest("#frefother")) { autoSong = false; working.delete("refsong"); root.classList.add("pickown"); if (phone()) go("choose"); else $("s1").scrollIntoView({ behavior: "smooth", block: "start" }); apply(); return; }
    if (t.closest("#fback")) { back(); return; }
    const cr = t.closest<HTMLElement>("[data-crumb]");
    if (cr) {
      const to = cr.dataset.crumb;
      if (to === "reel") closeTool();
      else if (to === "start" || to === "flow") go(to === "flow" && clipsOk() ? "clips" : order()[0]);
      return;
    }
    // computers: a step at the top opens its section (one that is done, or the one now)
    const stepLi = t.closest<HTMLElement>("#fsteps li");
    if (stepLi && !phone() && !revealed && stepLi.dataset.s !== "no") { const to = ({ 1: "s1", 2: "s2", 3: "fai" } as const)[+stepLi.dataset.f! as 1 | 2 | 3]; if (to) openSection(to); return; }
    const secHead = t.closest<HTMLElement>("#s1 > .sh, #s2 > .sh");   // computers: a section's head opens that section
    if (secHead && root.classList.contains("fopen") && !phone()) { openSec = secHead.parentElement!.id === "s1" ? "s1" : "s2"; apply(); return; }
    if (t.closest("#fadd")) { $("addv").click(); return; } // the "+" tile at the end of the clips
    if (t.closest("#fapply")) { closeTool(); return; } // Edit Options: Apply (every change is already in the Reel)
    const fd = t.closest<HTMLElement>("[data-fd]");
    if (fd) { done10(fd.dataset.fd!); return; }
    if (t.closest("#fadjust")) { go("adjust"); return; }
    if (t.closest("#slen") && e.isTrusted) lengthTouched = true;
    if (t.closest("#fgen")) {
      // Generate needs an account, free or paid: nobody signed in (or it cannot be checked), so sign-in opens in a popup
      // over the page and this Reel is generated when it is done (signInHere). The phone app's hidden studio (/engine) is signed in by
      // the app itself.
      if (!signInOk && !inEngine) {
        // known signed out: the sign-in popup opens straight away
        if (signInNeed) { const done = () => { signInNeed = false; signInOk = true; const g = $<HTMLButtonElement>("fgen"); g.disabled = false; checking = true; apply();
            void Promise.resolve(live()?.account?.()).catch(() => {}).finally(() => { checking = false; apply(); g.click(); }); };
          signInHere(done); return; }
        void (async () => {
          const go = () => { signInOk = true; const g = $<HTMLButtonElement>("fgen"); g.disabled = false; g.click(); };
          // just signed in: the studio learns the plan first (it asked while nobody was signed in), so a Free account gets
          // the Shubix AI / Free edit choice like one signed in from the start
          const fresh = async () => { checking = true; apply(); try { await live()?.account?.(); } catch { /* the edit goes on */ } finally { checking = false; apply(); } go(); };
          checking = true; apply();
          const need = await needsSignIn().finally(() => { checking = false; apply(); });
          if (need) return signInHere(() => void fresh());   // in a popup over this page: the Reel stays (no save and reload: an iPhone ran out of memory)
          go();
        })();
        return;
      }
      // too few credits: said at once, before any waiting (Top up, or a free edit); never for the Free edit chosen before Make
      // (on a plan its button did nothing once the credits were used up, 2026-12-19)
      if (root.dataset.how !== "free" && live()?.aiPrice?.().low) { void live()!.askLow!().then(() => { if (live()?.aiPrice?.().low) return; const g = $<HTMLButtonElement>("fgen"); g.disabled = false; g.click(); }); return; }   // (Free edit goes on; Top up and closing it do not)
      // still being read: the one popup shows it now, and this goes on by itself when it is done
      if (!stopped().song && !stopped().clips && (working.size > 0 || aiRunning() || !made())) { wantGen = true; apply(); return; }
      // Free: first, once per Reel, Shubix AI (the plans, credits) or the Free edit (the phone's own edit), or ✕ to stay here
      const st = live(), run = ++aiRunNo;
      going++;
      void (async () => { try {
        // after a Stop: Continue reads it again and the popup shows it; the Reel is made by itself when it is done
        const nd = await st?.askNotDone?.();
        if (nd === "go") { wantGen = true; apply(); return; }
        if (nd === "stay") return;
        if (st?.aiRetry?.()) { aiGo = true; apply(); }   // Shubix AI was down for this Reel: asked again (the same Reel, no new question)
        // what the reading found, before Shubix AI and before any credits
        const enough = (await st?.askShort?.()) ?? "go";
        if (enough === "stop") { apply(); return; }
        if (enough === "again") { wantGen = true; apply(); return; }
        // nothing chosen for this Reel yet (back from Pricing, or its popup closed with ✕): asked again, never "the same Reel"
        // (the edit made while reading was saved with it and counted as made: ✕, then Make Reel opened the editor, 2026-11-28)
        const change = askBack || choiceWait ? "go" : st?.changeGate ? await st.changeGate() : "go";   // changed since the Reel was made: a new Reel, or the old one
        askBack = false; delete root.dataset.askBack;
        if (change === "stay") return;
        if (change === "old") return st?.keepOldReel?.();
        const r = change === "same" ? "skip" : st?.upsell ? await st.upsell() : "skip";   // (nothing changed: the same Reel, no new credits)
        if (r === "close" && change === "new") return st?.keepOldReel?.();
        if (r === "upgrade" || r === "close") { choiceWait = true; apply(); return; }
        choiceWait = false; aiGo = true; openWait = true; apply();
        // the popup shows the work on every screen size; the Reel opens once Shubix is done
        await new Promise((ok) => setTimeout(ok, 400)); apply();
        // the AI's Reel, not the first one: as long as work goes on (50 clips may take minutes; a fixed 3 minutes closed the
        // popup halfway and Make Reel had to be pressed again); given up only after 20 s with nothing working and no Reel
        // Shubix's plan waited for with nothing running at all (it stood "stuck" for ever): after 10 s its next step is
        // tried again, after 30 s the popup says so (Retry / Close), never a silent wait
        for (let idle = 0, still = 0; run === aiRunNo && (aiWorking() || !made()) && idle < 66; ) {
          await new Promise((ok) => setTimeout(ok, 300)); apply();
          idle = aiWorking() || working.size > 0 || shubixBusy() ? 0 : idle + 1;
          still = aiRunning() || working.size > 0 || !aiWorking() ? 0 : still + 1;
          if (still === 33) live()?.aiKick?.();
          if (still >= 100) { live()?.aiStalled?.(); break; }
        }
        // the Reel is made: Making stays until its preview is ready (copies, sound, the first pictures), then the editor opens;
        // it opened at once and the preview stood blank while the song played, the clips still being worked on (2026-12-12)
        if (run === aiRunNo && made()) { await st?.previewReady?.(30000); st?.rvFresh?.(); apply(); }   // (rvFresh: Shubix's own version, shown first on Your Reel is ready)
        openWait = false;
        if (run === aiRunNo && !made()) { aiGo = false; wantGen = false; apply(); return; }   // no Reel after all that: never a dead Make Reel
        if (run === aiRunNo && made() && phone()) {   // phones: the finished Reel, with its timeline (also when it is opened again after Back)
          revealed = true; mark(true); apply(); window.scrollTo({ top: 0 });
          requestAnimationFrame(() => { void st?.saveNow?.(); });   // the review first: Edit opens the timeline and the tools
          return;
        }
        if (run === aiRunNo && made()) {
          revealed = true; mark(true); apply(); window.scrollTo({ top: 0 }); // the editor from its top: the breadcrumb, the Reel's name and Export
          setAddress("/editor?session=1"); // show this live Reel at /editor without reloading or saving it first
          requestAnimationFrame(() => { void st?.saveNow?.(); }); // the review first: Edit opens the timeline and the tools
        }
      } finally { going--; apply(); } })();
      return;
    }
    const ft = t.closest<HTMLButtonElement>("#ftabs button");
    if (ft) {
      // Videos, Photos (a Photo Reel) or Mix (a Beat Reel with both): each takes only what it says (steps.ts)
      const want = ft.dataset.ft, photos = want === "photos";
      if (photos !== has("photomode")) (photos ? $("photokind") : root.querySelector<HTMLButtonElement>('#kind [data-k="music"]'))?.click();
      root.classList.toggle("mixmode", want === "mix");
      const vf = $<HTMLInputElement>("vfile"), IMG = "image/*,.jpg,.jpeg,.png,.webp,.heic,.heif", VID = "video/*,.mov,.mp4,.m4v,.3gp";
      vf.accept = want === "mix" ? `${VID},${IMG}` : photos ? IMG : VID;
      setTimeout(() => { (live() as { wantPaint?: () => void } | undefined)?.wantPaint?.(); apply(); });
      return;
    }
  }, { capture: true, ...sig });

  // screens 9 and 10 (phones): Exporting, then Reel Exported with the video, Share / Save / Download and the caption
  const capHome = { box: $("postcap").parentElement!, next: $("postcap").nextElementSibling };
  const exporting = (p: number) => {
    const pc = Math.round(Math.max(0, Math.min(1, p)) * 100);
    setText($("fexppct"), pc + "%");
    $("fexpring").style.setProperty("--p", String(pc));
    root.querySelectorAll<HTMLElement>("#fexplist li").forEach((li) => { const at = +li.dataset.at!; setClass(li, "ok", p >= at); setClass(li, "now", p < at && p >= at - 0.35); });
  };
  const showDone = (title?: string) => {
    const v = $<HTMLVideoElement>("fdvideo"), url = $<HTMLAnchorElement>("dlvid").href;
    if (url && v.src !== url) v.src = url;
    setText($("fdsize"), /([\d.]+ ?MB)/.exec(title ?? "")?.[1] ? `Size: ${/([\d.]+ ?MB)/.exec(title ?? "")![1]}` : "");
    if (!$("postcap").hidden) $("fdcap").append($("postcap"));
    $("fdone").hidden = false;
  };
  const done10 = (what: string) => {
    const share = $<HTMLButtonElement>("savevid"), dl = $<HTMLAnchorElement>("dlvid");
    if (what === "close") {
      $("fdone").hidden = true;
      $<HTMLVideoElement>("fdvideo").pause();
      if ($("postcap").parentElement === $("fdcap")) capHome.box.insertBefore($("postcap"), capHome.next);
    } else if (what === "again") {
      // Make another Reel: the editor's own Leave (it asks first; this Reel stays a draft in My Reels)
      done10("close"); window.dispatchEvent(new Event("edx-leave"));
    } else if (what === "download" || !share.onclick) dl.click(); // no share sheet here (a computer): the file is saved
    else share.click(); // the phone's share sheet: Instagram, WhatsApp, "Save Video" to Photos
  };
  /* ---- Get featured: after an export, the person may share the Reel with Shubix to be posted on its pages with their
   * name (BE/api server/autopostShowcase.ts). Only with their yes; nothing is posted before an administrator picks it. ---- */
  const featReset = () => {
    $<HTMLInputElement>("featyes").checked = false; $<HTMLButtonElement>("featgo").disabled = true;
    setText($("featgo"), "Send to Shubix"); $("featmsg").hidden = true; $("featbox").hidden = false;
  };
  $("featyes").addEventListener("change", () => { $<HTMLButtonElement>("featgo").disabled = !$<HTMLInputElement>("featyes").checked; }, sig);
  $("featgo").addEventListener("click", async () => {
    const go = $<HTMLButtonElement>("featgo"), msg = $("featmsg"), url = $<HTMLAnchorElement>("dlvid").href;
    if (!url || !$<HTMLInputElement>("featyes").checked) return;
    go.disabled = true; setText(go, "Sending…"); msg.hidden = true;
    const say = (t: string) => { setText(msg, t); msg.hidden = false; };
    try {
      const blob = await (await fetch(url)).blob(), form = new FormData();
      form.append("file", blob, "reel.mp4"); form.append("consent", "yes"); form.append("handle", $<HTMLInputElement>("feathandle").value.trim());
      // joined Explore's challenge (Explore → Join the challenge): shared for it
      try { const ch = localStorage.getItem("shubix.challenge"); if (ch) form.append("challenge", ch); } catch { /* private mode */ }
      const r = await fetch("/api/showcase", { method: "POST", body: form, credentials: "include" });
      if (r.ok) { setText(go, "Sent ✓"); say("Thank you! If we post it, your name goes with it."); return; }
      const j = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
      say(r.status === 401 ? "Sign in to share your Reel with Shubix." : j?.error?.message || "It could not be sent. Try again.");
    } catch { say("It could not be sent. Check your connection and try again."); }
    go.disabled = false; setText(go, "Send to Shubix");
  }, sig);
  root.addEventListener("studio-task", (e) => {
    const d = (e as CustomEvent<TaskEvent>).detail;
    if (d.id === "export" && d.state === "start") $("featbox").hidden = true;
    if (d.id === "export" && d.state === "done") { featReset(); if (phone()) $("fdbody").append($("featbox")); }
  }, sig);
  root.addEventListener("studio-task", (e) => {
    const d = (e as CustomEvent<TaskEvent>).detail;
    if (d.id !== "export" || !phone()) return;
    if (d.state === "start") { $("fdone").hidden = true; exporting(0); $("fexp").hidden = false; setText($("fexpcancel"), "Cancel export");
      // as the board: what is being made (quality · frame rate · length)
      const q = root.querySelector<HTMLElement>('#xres [aria-pressed="true"]')?.dataset.r, f = root.querySelector<HTMLElement>('#xfps [aria-pressed="true"]')?.dataset.f, dur = (root as unknown as { __studio?: { dur?: number } }).__studio?.dur ?? 0;
      setText($("fexpinfo"), q && f ? `${q === "4k" ? "4K" : q + "p"} · ${f} fps · ${Math.floor(Math.round(dur) / 60)}:${String(Math.round(dur) % 60).padStart(2, "0")}` : ""); }
    else if (d.state === "progress") exporting(d.p ?? 0);
    else { $("fexp").hidden = true; if (d.state === "done") showDone(d.title); }
  }, sig);

  /* ---- Copy a Reel (/create/copy): the Reel to copy is picked first, straight from the page (before, it was only in the
   * finished Reel's editing modes). Picking it presses the studio's own Copy a Reel (#copycard -> the "Copy a Reel" mode
   * -> #reffile, read by the engine); its file is kept here for its song. Once the Reel is read (not at the same time:
   * one heavy job at a time on a phone), its own song becomes the Reel's song, unless one was chosen already; "Use its
   * song" brings it back after another song. ---- */
  const pickRef = () => {
    if (refName) { $("refchange").click(); return; }   // a Reel is already copied: Change Reel
    $("copycard").click();
  };
  const refSong = () => {
    if (!refFile) return;
    root.classList.remove("pickown");
    const dt = new DataTransfer(); dt.items.add(refFile);
    const mf = $<HTMLInputElement>("mfile"); mf.files = dt.files; mf.dispatchEvent(new Event("change", { bubbles: true }));
  };
  // captured on the way down, before the engine reads the file and empties the input
  root.addEventListener("change", (e) => {
    const inp = e.target as HTMLInputElement;
    if (inp.id !== "reffile" || !inp.files?.[0]) return;
    const prevRef = refName, sn = (live() as { songName?: string } | undefined)?.songName ?? "";
    refFile = inp.files[0]; refName = refFile.name;
    songFollows = !!prevRef && !!sn && sn === prevRef.replace(/.[^.]+$/, "");
    setText($("frefpick"), "Change Reel");
    setFlag($("frefsong"), "hidden", false);
    // its song comes with it: no Choose Music screen (phones go straight to the clips; Music stays reachable to change
    // it). Next / Generate wait for that song like for any song (refsong, then the engine's song task)
    if (!done("s1") || songFollows) { autoSong = true; working.add("refsong"); apply(); }
    if (step === "intro" || step === "choose") go("clips");
  }, { capture: true, ...sig });
  // what the engine says about the Reel being read ("Reading the Reel: cuts 40%", then what it found)
  const refMo = new MutationObserver(() => {
    const t = ($("refinfo").textContent ?? "").trim(); if (!t) return;
    setText($("frefst"), t);
    if (!autoSong || /^Reading/.test(t)) return;
    autoSong = false;
    if (!/could not read/i.test(t) && (!done("s1") || songFollows) && !$("mpick").classList.contains("busy")) refSong();
    songFollows = false;   // the engine's song task takes over
    working.delete("refsong"); apply();
  });
  refMo.observe($("refinfo"), { childList: true, characterData: true, subtree: true });

  // the popup's Cancel during Shubix AI: back to the clips, nothing opens
  root.addEventListener("studio-cancelled", () => { if (step === "adjust" && !done("s1")) go("choose"); else apply(); }, sig);
  // Shubix AI could not be reached (its popup says so): the steps stop waiting, Make Reel is on again
  root.addEventListener("studio-ai-down", () => { aiRunNo++; aiGo = false; wantGen = false; if (step === "analyse") go("clips"); else apply(); }, sig);
  // its Retry: as Make Reel again (the same Reel, no new question), so the editor opens by itself when Shubix is done
  // a tap during the countdown: the creator is still working; Generate is theirs to press
  document.addEventListener("pointerdown", () => { if (autoAt) { autoStop(true); apply(); } }, { ...sig, capture: true });   // (the whole page: the menu too)
  root.addEventListener("studio-ai-retry", (e) => { if (revealed || inEngine) return; e.preventDefault(); const g = $<HTMLButtonElement>("fgen"); g.disabled = false; g.click(); }, sig);
  root.addEventListener("studio-ai-cancel",() => { aiRunNo++; aiGo = false; if (step === "analyse") go("clips"); else apply(); }, sig);
  // a song that is ready moves the phones on to adjusting it
  let wasSong = done("s1");
  // the engine's progress (reading the clips, the beats, the AI) fills the checklist and the ring
  root.addEventListener("studio-task", (e) => {
    const d = (e as CustomEvent<TaskEvent>).detail, line = LINE_OF[d.id];
    // Copy a Reel whose Reel has no sound we can read: the Music card opens, to choose a song
    if (d.id === "song" && d.state === "fail" && kind === "copy") root.classList.add("pickown");
    // a song on its way: the clips can be added now
    if (d.id === "song" && d.state === "start") { $("s2").classList.remove("locked"); if (step === "choose" && phone()) go("clips"); }
    // Shubix is thinking (planning, re-planning): the preview shows a loader, not the first version made without it
    if (d.id === "ai") setClass(root, "aithink", d.state === "start" || d.state === "progress");
    if (WAIT.has(d.id)) {
      if (d.state === "start" || d.state === "progress") working.add(d.id);
      else working.delete(d.id); // done, failed (the Reel goes on without it) or cleared
      apply();
    }
    if (line) lines.set(line, d.state === "done" ? "ok" : d.state === "fail" || d.state === "clear" ? lines.get(line) ?? "ok" : "now");
    if (d.id === "clips" && d.p !== null) pct = Math.max(pct, Math.round(d.p * 60));
    if (d.id === "clips" && d.title) { setText($("fant"), d.state === "done" ? "Clips read" : "Reading your clips…"); setText($("fand"), d.title); }
    paintAi();
  }, sig);

  // the browser's Back / Forward between the flow's screens: Next.js keeps the page, the flow shows the screen kept
  // not enough clips for the Reel's length: the music page, to shorten it
  root.addEventListener("studio-goto", () => { if (phone()) go("adjust"); else $("s1").scrollIntoView({ behavior: "smooth", block: "start" }); }, sig);
  // the phone reloaded the page and the studio put the song and clips back: their screen
  root.addEventListener("studio-restored", () => go(order().includes("clips") ? "clips" : order()[0]), sig);
  window.addEventListener("popstate", (e) => {
    const f = (e.state as { fflow?: Mark } | null)?.fflow;
    if (!f) return;
    depth = f.n;
    const screen = f.step !== step || f.revealed !== revealed;
    step = f.step;
    revealed = f.revealed;
    toolMarked = f.tool;
    if (root.dataset.tool && root.dataset.tool !== f.tool) closeTool();
    if (f.tool && root.dataset.tool !== f.tool) root.querySelector<HTMLButtonElement>(`.tool[data-tool="${f.tool}"]`)?.click(); // Forward into a tool
    apply();
    if (screen) window.scrollTo({ top: 0 });
  }, sig);
  // a tool opened on the phones' Reel gets its own entry; closed with its own buttons, that entry is left again
  const toolMark = () => {
    const tool = root.dataset.tool ?? "";
    if (tool === toolMarked || !has("fpost")) return;
    if (tool && !toolMarked) { toolMarked = tool; mark(true); }
    else if (!tool && (history.state as { fflow?: Mark } | null)?.fflow?.tool) { toolMarked = ""; history.back(); }
    else { toolMarked = tool; mark(false); }
  };

  const mo = new MutationObserver(() => {
    toolMark();
    const s = done("s1");
    // the song ready: until the person chooses, a Reel of 30 s on its best part (a short song whole)
    if (s && !wasSong && !lengthTouched && (kind === "music" || kind === "photo")) {
      const [m, sc] = ($("mdur").textContent ?? "").split(":").map(Number);
      if ((m || 0) * 60 + (sc || 0) > 45) root.querySelector<HTMLButtonElement>('#slen [data-l="30"]')?.click();
    }
    wasSong = s;
    apply();
  });
  mo.observe(root, { attributes: true, attributeFilter: ["class", "data-tool", "data-nomake"] });
  ["s1", "s2", "s3", "copycard", "s1st"].forEach((id) => mo.observe($(id), { attributes: true, attributeFilter: ["class", "aria-pressed"], childList: true, characterData: true, subtree: id === "s1st" }));
  mo.observe($("aistat"), { attributes: true, attributeFilter: ["hidden"], childList: true, characterData: true, subtree: true });
  window.addEventListener("resize", apply, sig);
  // the waveform appears (or changes size) with the flow's steps: the engine draws it again on a resize
  let waveW = 0;
  const ro = new ResizeObserver(() => { const w = $("mwave").clientWidth; if (w && w !== waveW) { waveW = w; window.dispatchEvent(new Event("resize")); } });
  ro.observe($("mwave"));
  // this page's first screen (a reload starts the flow again: the song and clips were not kept)
  mark(false);
  apply();
  // go=1 / back from Pricing: nothing else may come to look again once the Reel is back (the last reading ended before
  // it was ready, 2026-11-28 on qa: the popup never opened), so it is looked at each second for up to 3 minutes
  if (autoGo) {
    // back from Pricing: a loader over the page until the popup opens (the page looked done for 2-3 s and was clicked)
    if (askBack) { root.classList.add("askwait"); setText($("openh"), "Getting your Reel back…"); setText($("openstep"), "Your song and clips, then how to make it"); }
    const t0 = Date.now(), tick = setInterval(() => {
      if (!autoGo || Date.now() - t0 > 180_000) { clearInterval(tick); root.classList.remove("askwait"); }
      else {
        // it could not open, or another question came first (too few clips…): the loader does not cover it
        const pop = root.querySelector<HTMLElement>("#cconf");
        if (has("openfail") || (pop && pop.getBoundingClientRect().height > 0)) root.classList.remove("askwait");
        if (askBack && !has("opening")) { setText($("openh"), "Getting your Reel back…"); setText($("openstep"), "Your song and clips, then how to make it"); } apply(); }
    }, 1000);
    ac.signal.addEventListener("abort", () => clearInterval(tick));
  }
  return () => { root.classList.remove("askwait"); ac.abort(); mo.disconnect(); ro.disconnect(); refMo.disconnect(); place(false); };
}
