// Learning what works: every posted video is scored against the channel's own usual (its median), so a channel
// that grows does not make old videos look bad. Each choice (what kind of video, its hook, its length, its hour) keeps
// the scores of the videos that used it. The next video takes, for each choice, the option with the best score — a
// careful score: few videos pull it toward the usual — and now and then (explore) tries the least tried option, so a
// good idea never tried is still found.

/** how one video did: its views against the channel's median, shares and saves counted heavier (people liked it enough
 * to pass it on), as a log (twice the usual = +0.69, half = -0.69) */
export function scoreOf(stats, median) {
  const views = Math.max(0, stats.views || 0), extra = 3*(stats.shares || 0) + 2*(stats.saved || 0) + (stats.comments || 0) + 0.5*(stats.likes || 0);
  return Math.log((views + 5*extra + 1)/(Math.max(1, median) + 1));
}
export const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); if(!s.length) return 0; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m-1] + s[m])/2; };

/** the careful score of each option of each choice: (sum of scores) / (count + 3): three "usual" videos to start with */
export function tally(posts, choices) {
  const t = {};
  for (const [dim, opts] of Object.entries(choices)) { t[dim] = {}; for (const o of opts) t[dim][o] = { n: 0, sum: 0 }; }
  for (const p of posts) { if (typeof p.score !== "number" || !p.plan) continue;
    for (const dim of Object.keys(choices)) { const o = p.plan[dim]; if (t[dim][o]) { t[dim][o].n++; t[dim][o].sum += p.score; } } }
  for (const dim of Object.keys(t)) for (const o of Object.keys(t[dim])) { const x = t[dim][o]; x.mean = x.sum/(x.n + 3); }
  return t;
}

/** the next video's plan: per choice the best option, or (explore share of the time) the least tried */
export function nextPlan(posts, choices, { explore = 0.2, rand = Math.random } = {}) {
  const t = tally(posts, choices), plan = {}, why = {};
  for (const [dim, opts] of Object.entries(choices)) {
    const rows = opts.map((o) => ({ o, ...t[dim][o] }));
    if (rand() < explore) { const least = Math.min(...rows.map((r) => r.n)), few = rows.filter((r) => r.n === least); plan[dim] = few[Math.floor(rand()*few.length)].o; why[dim] = "trying it (least tried)"; }
    // equal ones (all of them before any video is measured) in a random order: else the first option won every time
    else { for (const r of rows) r.r = rand(); rows.sort((a, b) => b.mean - a.mean || a.n - b.n || a.r - b.r); plan[dim] = rows[0].o; why[dim] = rows[0].n ? `best so far (${rows[0].n} videos)` : "no data yet"; }
  }
  return { plan, why };
}

/** what was learned, in words: per choice the best and the worst option that has at least 2 videos */
export function report(posts, choices) {
  const t = tally(posts, choices), lines = [];
  for (const [dim, opts] of Object.entries(t)) {
    const seen = Object.entries(opts).filter(([, x]) => x.n >= 2).sort((a, b) => b[1].mean - a[1].mean);
    if (seen.length >= 2) lines.push(`${dim}: "${seen[0][0]}" works best (${seen[0][1].n} videos), "${seen[seen.length-1][0]}" least (${seen[seen.length-1][1].n})`);
  }
  return lines;
}
