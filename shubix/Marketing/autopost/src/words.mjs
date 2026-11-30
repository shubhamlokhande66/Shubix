// The words of a video, in the plan's language (brand.json words.<lang>, english when that one has none): the hook on
// screen (Roman letters: FFmpeg's drawtext cannot join Devanagari) and spoken (its own script, for the voice), the
// caption, the tips and the end card; {topic} and {clips} filled in; a song's credit line when its licence wants one.
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
const one = (list, rand) => (list && list.length ? list[Math.floor(rand() * list.length)] : null);
/** a line is "text" (shown and said alike) or { screen, say } */
const parts = (line) => (line && typeof line === "object" ? { screen: line.screen, say: line.say || line.screen } : { screen: line, say: line });

/** the brand's words for a language: words.<lang>, or the old flat brand.json (hooks, captions, … at the top) */
export function wordsOf(config, lang) {
  const w = config.words || {};
  return w[lang] || w.english || Object.values(w)[0] || { hooks: config.hooks, kindHooks: config.kindHooks, captions: config.captions, tips: config.tips };
}

export function wordsFor(config, plan, { clips = 8, credit = "", rand = Math.random } = {}) {
  const v = { topic: plan.topic || "", clips }, W = wordsOf(config, plan.lang);
  // a kind with its own hooks (a video about one feature) says them; the others by the hook's style
  const line = parts(one(W.kindHooks?.[plan.kind], rand) || one(W.hooks?.[plan.hook], rand) || "Made with one tap");
  const hook = fill(line.screen, v).slice(0, 90), say = fill(line.say, v).slice(0, 200);
  const body = fill(one(W.captions?.[plan.kind], rand) || hook, v);
  const tips = (one(W.tips, rand) || []).map((t) => fill(t, v));
  return { hook, say, voice: W.voice || "en", end: W.end || "", tips, title: hook.slice(0, 100), caption: [body, credit].filter(Boolean).join("\n") };
}

/** "13-20s" -> a length inside it, in seconds */
export function lengthOf(range, rand = Math.random) {
  const m = /^(\d+)-(\d+)s$/.exec(String(range || "")); if (!m) return 15;
  const a = +m[1], b = +m[2]; return Math.round(a + rand() * (b - a));
}
