/** My trends (administrators): the kinds of Reels Shubix learns from, and what the overview says of them; one copy for the
 * website (components/organisms/TrendLibrary.tsx) and the Android app (app/trends.tsx). Teaching itself runs in the
 * website's studio. The server's own list: styles.ts CATEGORIES. */
export const STYLE_KINDS: readonly (readonly [string, string])[] = [["wedding", "Wedding"], ["travel", "Travel"], ["festival", "Festival"], ["dance", "Dance"], ["talking", "Talking"], ["product", "Product"],
  ["food", "Food"], ["fitness", "Fitness"], ["vlog", "Vlog"], ["birthday", "Birthday"], ["car", "Car & bike"], ["shop", "Shop & opening"], ["event", "Event & party"], ["other", "Other"]];
export const styleKindName = (k?: string) => STYLE_KINDS.find(([v]) => v === k)?.[1] ?? "Other";

export const TRENDS = {
  title: "My trends", subtitle: "Teach Shubix from real Reels: each kind's cuts, pace, transitions and look.",
  learn: ["Learn a new trend", "Any Reels: Shubix sorts them by kind"],
  log: ["Learning log", "What was learned, and what could not be"],
  users: ["Reels from users", "Copied and made Reels waiting to teach"],
  knows: "What Shubix knows", teach: "Tap a kind to teach it more", needs: "Needs Reels",
} as const;
/** a kind is known from 2 Reels on */
export const KNOWN_FROM = 2;
/** what every creator's Reels use: the shared Reels of each kind (the app's own Reels, and the ones taught) */
export function trendsView(cats: Record<string, { shared?: number } | undefined>) {
  const kinds = STYLE_KINDS.map(([k, n]) => { const reels = cats[k]?.shared ?? 0; return { k, n, reels, line: reels ? `${reels} Reel${reels === 1 ? "" : "s"} learned` : "Nothing learned yet", few: reels < KNOWN_FROM, label: `${n}: ${reels} Reels learned. Teach more` }; });
  return { kinds, reels: kinds.reduce((a, x) => a + x.reels, 0), knows: `${kinds.filter((x) => !x.few).length} of ${kinds.length}` };
}
