// The three platforms, from their official APIs only (read 2026-11-30):
//  - Instagram Reels: container (media_type=REELS, video_url) -> status_code FINISHED -> media_publish. With a system
//    user's token (Unified login, graph.facebook.com, never ends) or an Instagram-login one (graph.instagram.com, 60 days,
//    renewed by refreshInstagramToken)
//  - Facebook Page Reels: video_reels start -> rupload with file_url -> finish (video_state=PUBLISHED)
//  - YouTube: OAuth refresh -> resumable videos.insert (snippet, status) -> PUT the bytes
// The video is read from its public https address (Instagram and Facebook fetch it themselves).
const V = "v27.0", G = `https://graph.facebook.com/${V}`, IGH = `https://graph.instagram.com/${V}`;
const form = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]));

/** an "Instagram login" token (IG…, graph.instagram.com, 60 days, renewed); any other is a Facebook one (EAA…: a
 * system user's from "API setup with Unified login", which never ends), read through graph.facebook.com. Meta gives
 * new apps only Unified login (2026-12-01): the same /media, /media_publish and /insights, on the other host. */
export const igLoginToken = (token) => /^IG/.test(token || "");
// the run never passed a wait (2026-12-01: "wait is not a function" on the first live post): a real one by default
export function instagram({ http, userId, token, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const IG = igLoginToken(token) ? IGH : G;
  return {
    name: "instagram",
    async publish(post) {
      const c = await http("instagram", `${IG}/${userId}/media`, { method: "POST", body: form({ media_type: "REELS", video_url: post.videoUrl, caption: post.caption, share_to_feed: true, thumb_offset: post.coverMs ?? 0, access_token: token }) });
      // the docs: ask once a minute, for no more than 5 minutes (here 10 tries, 30 s apart: short Reels finish sooner)
      for (let i = 0; ; i++) {
        const s = await http("instagram", `${IG}/${c.id}?fields=status_code,status&access_token=${encodeURIComponent(token)}`);
        if (s.status_code === "FINISHED") break;
        if (s.status_code === "ERROR" || s.status_code === "EXPIRED" || i >= 9) throw new Error(`instagram: the video was not accepted (${s.status_code}${s.status ? ": " + s.status : ""})`);
        await wait(30000);
      }
      const p = await http("instagram", `${IG}/${userId}/media_publish`, { method: "POST", body: form({ creation_id: c.id, access_token: token }) }, { tries: 1 });   // never twice: a retry could post it again
      return { remoteId: p.id };
    },
    async stats(remoteId) {
      const m = await http("instagram", `${IG}/${remoteId}?fields=like_count,comments_count,permalink&access_token=${encodeURIComponent(token)}`);
      const out = { likes: m.like_count ?? 0, comments: m.comments_count ?? 0, url: m.permalink };
      // insights names change between versions: each asked alone, a refused one is left out
      for (const k of ["views", "reach", "saved", "shares"]) {
        try { const r = await http("instagram", `${IG}/${remoteId}/insights?metric=${k}&access_token=${encodeURIComponent(token)}`, {}, { tries: 1 }); const v = r.data?.[0]?.values?.[0]?.value; if (typeof v === "number") out[k] = v; } catch { /* not offered */ }
      }
      return out;
    },
  };
}

/** a new long-lived Instagram token for one at least a day old and not expired (60 days more): GET refresh_access_token */
export async function refreshInstagramToken(http, token) {
  const r = await http("instagram", `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, {}, { tries: 2 });
  if (!r.access_token) throw new Error("instagram: no token came back");
  return { token: r.access_token, until: Date.now() + (r.expires_in || 5184000) * 1000 };
}

/** `token` is the Page's own token; or, with none, `userToken` (a system user's, EAA…, the Page assigned to it) asks
 * the Page for one once: GET /<page>?fields=access_token. A system user's Page token never ends either */
export function facebook({ http, pageId, token, userToken }) {
  const pageToken = async () => {
    if (token) return token;
    const r = await http("facebook", `${G}/${pageId}?fields=access_token&access_token=${encodeURIComponent(userToken)}`);
    if (!r.access_token) throw new Error("facebook: no Page token came back (is the Page assigned to the system user?)");
    return (token = r.access_token);
  };
  return {
    name: "facebook",
    async publish(post) {
      const token = await pageToken();
      const s = await http("facebook", `${G}/${pageId}/video_reels`, { method: "POST", body: form({ upload_phase: "start", access_token: token }) });
      await http("facebook", `https://rupload.facebook.com/video-upload/${V}/${s.video_id}`, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: post.videoUrl } });
      await http("facebook", `${G}/${pageId}/video_reels`, { method: "POST", body: form({ video_id: s.video_id, upload_phase: "finish", video_state: "PUBLISHED", description: post.caption, title: post.title, access_token: token }) }, { tries: 1 });
      return { remoteId: s.video_id };
    },
    async stats(remoteId) {
      const token = await pageToken();
      const r = await http("facebook", `${G}/${remoteId}/video_insights?metric=blue_reels_play_count,post_impressions_unique,post_video_avg_time_watched,post_video_social_actions&access_token=${encodeURIComponent(token)}`);
      const v = (n) => r.data?.find((d) => d.name === n)?.values?.[0]?.value;
      const social = v("post_video_social_actions") || {};
      return { views: v("blue_reels_play_count") ?? 0, reach: v("post_impressions_unique") ?? 0, avgWatchMs: v("post_video_avg_time_watched") ?? 0, shares: social.SHARE ?? social.share ?? 0 };
    },
  };
}

export function youtube({ http, clientId, clientSecret, refreshToken, fetchVideo }) {
  let access = null, until = 0;
  const auth = async () => {
    if (access && Date.now() < until - 60000) return access;
    const t = await http("youtube", "https://oauth2.googleapis.com/token", { method: "POST", body: form({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }) });
    access = t.access_token; until = Date.now() + (t.expires_in || 3600) * 1000; return access;
  };
  return {
    name: "youtube",
    async publish(post) {
      const bytes = await fetchVideo(post.videoUrl), tok = await auth();
      const meta = { snippet: { title: post.title, description: post.caption, tags: post.tags || [], categoryId: post.categoryId || "22" },
        status: { privacyStatus: "public", selfDeclaredMadeForKids: false, containsSyntheticMedia: !!post.synthetic } };
      const start = await http("youtube", "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
        { method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(bytes.length), "X-Upload-Content-Type": "video/mp4" }, body: JSON.stringify(meta) }, { raw: true });
      const where = start.headers.get("location"); if (!where) throw new Error("youtube: no upload address was given");
      const v = await http("youtube", where, { method: "PUT", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "video/mp4" }, body: bytes }, { timeoutMs: 600000, tries: 1 });
      return { remoteId: v.id };
    },
    async stats(remoteId) {
      const r = await http("youtube", `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(remoteId)}`, { headers: { Authorization: `Bearer ${await auth()}` } });
      const s = r.items?.[0]?.statistics || {};
      return { views: +s.viewCount || 0, likes: +s.likeCount || 0, comments: +s.commentCount || 0 };
    },
  };
}
