// The words of a video: its hook (on screen in the first seconds, and the YouTube title) and its caption, from the
// brand's own lines (brand.json hooks / captions) with {topic} and {clips} filled in; a song's credit line when its
// licence wants one (CC BY).
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
const one = (list, rand) => (list && list.length ? list[Math.floor(rand() * list.length)] : "");

export function wordsFor(config, plan, { clips = 8, credit = "", rand = Math.random } = {}) {
  const v = { topic: plan.topic || "", clips };
  // a kind with its own hooks (a video about one feature) says them; the others by the hook's style
  const hook = fill(one(config.kindHooks?.[plan.kind], rand) || one(config.hooks?.[plan.hook], rand) || "Made with one tap", v).slice(0, 90);
  const body = fill(one(config.captions?.[plan.kind], rand) || hook, v);
  return { hook, title: hook.slice(0, 100), caption: [body, credit].filter(Boolean).join("\n") };
}

/** "13-20s" -> a length inside it, in seconds */
export function lengthOf(range, rand = Math.random) {
  const m = /^(\d+)-(\d+)s$/.exec(String(range || "")); if (!m) return 15;
  const a = +m[1], b = +m[2]; return Math.round(a + rand() * (b - a));
}
