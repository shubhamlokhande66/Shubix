// Safety rules every post passes before it leaves: the caption fits every platform, nothing is posted twice, the daily
// caps of the platforms are never reached, and secrets never reach a log.

export const LIMITS = {
  instagram: { perDay: 50, caption: 2200, hashtags: 30, minSec: 3, maxSec: 900 },
  facebook: { perDay: 30, caption: 5000, hashtags: 30, minSec: 3, maxSec: 90 },
  youtube: { perDay: 100, caption: 5000, hashtags: 15, minSec: 1, maxSec: 180, title: 100 },
};
/** this brand's own cap: never more than its config allows, and well under the platform's */
export const capOf = (platform, cfg) => Math.min(cfg.maxPostsPerDay ?? 3, Math.floor(LIMITS[platform].perDay / 2));

export const hashtagsIn = (s) => (String(s).match(/#[\p{L}\p{N}_]+/gu) || []);

/** what is wrong with this post for this platform ([] = nothing) */
export function problems(post, platform, state, now = Date.now()) {
  const L = LIMITS[platform], out = [];
  if (!L) return [`unknown platform ${platform}`];
  const text = post.caption || "";
  if (text.length > L.caption) out.push(`caption longer than ${L.caption}`);
  if (hashtagsIn(text).length > L.hashtags) out.push(`more than ${L.hashtags} hashtags`);
  if (platform === "youtube" && (!post.title || post.title.length > L.title)) out.push(`title missing or longer than ${L.title}`);
  if (post.seconds && (post.seconds < L.minSec || post.seconds > L.maxSec)) out.push(`length ${post.seconds}s outside ${L.minSec}-${L.maxSec}s`);
  if (!post.videoUrl || !/^https:\/\//.test(post.videoUrl)) out.push("video is not at a public https address");
  if ((state.posts || []).some((p) => p.jobId === post.jobId && p.platform === platform && p.remoteId)) out.push("already posted");
  const day = (state.posts || []).filter((p) => p.platform === platform && p.remoteId && now - p.at < 86400000).length;
  if (day >= capOf(platform, state.config || {})) out.push("daily cap reached");
  return out;
}

/** a secret never printed: tokens and keys in any text become *** */
export function redact(text, secrets) {
  let s = String(text);
  for (const v of secrets) if (v && String(v).length >= 6) s = s.split(String(v)).join("***");
  return s.replace(/(access_token|client_secret|refresh_token)=[^&\s"]+/g, "$1=***");
}
