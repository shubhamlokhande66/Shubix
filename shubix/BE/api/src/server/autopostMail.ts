import { adminEmails } from "./core/admin";
import { frame, mailParts, sendMail, siteUrl } from "./core/mail";

/**
 * Autopost's emails to the admins (the owner, 2026-12-02), read from what each run writes to the state:
 *  - a video is ready (made at 6 in the morning, or a remake): what it is, when it goes out, and that it is posted by
 *    itself unless it is rejected in Admin → Autopost;
 *  - a video could not be made;
 *  - after posting: each platform, posted or failed.
 * A dry run (Live posting off) posts nothing, so it sends no posting email.
 */
interface Job { jobId: string; status: string; postAt: number; title?: string; videoUrl?: string; madeAt?: unknown; error?: unknown; plan?: Record<string, unknown> }
interface Post { jobId: string; platform: string; remoteId?: string; at: number; error?: string }
interface State { jobs: Job[]; posts: Post[] }

const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube" };
const when = (t: number) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const name = (j: Job) => j.title || String(j.plan?.idea || j.plan?.kind || j.jobId);

export type AutopostNote = { subject: string; line: string; rows: string[] };

/** what changed between two states that the admins are told about */
export function autopostNotes(before: State, after: State): AutopostNote[] {
  const old = new Map(before.jobs.map((j) => [j.jobId, j])), notes: AutopostNote[] = [];
  const newPosts = after.posts.slice(before.posts.length);
  for (const j of after.jobs) {
    const o = old.get(j.jobId);
    // made: a new video file (a first make or a remake)
    if (j.videoUrl && (j.videoUrl !== o?.videoUrl || j.madeAt !== o?.madeAt) && ["approved", "waiting"].includes(j.status)) {
      notes.push({ subject: `Autopost: video ready, "${name(j)}"`,
        line: j.status === "approved"
          ? `Ready, and posted by itself at ${when(j.postAt)} (India time). To stop it, open Admin → Autopost → Videos and Skip it (a new one is made in its place) or Remake it with what to change.`
          : `Ready. Its time (${when(j.postAt)}) has passed or it is a preview, so it waits for you: Post now in Admin → Autopost → Videos.`,
        rows: [`Video: ${j.videoUrl}`] });
    }
    // not made
    else if (j.status === "failed" && !j.videoUrl && o && o.status !== "failed") {
      notes.push({ subject: `Autopost: a video could not be made, "${name(j)}"`, line: `The video for ${when(j.postAt)} could not be made. Open Admin → Autopost → Videos to make it again.`, rows: [] });
    }
    // posted (or not): this write's own posts for the video
    const mine = newPosts.filter((p) => p.jobId === j.jobId);
    if (mine.length && ["posted", "failed"].includes(j.status)) {
      const ok = mine.filter((p) => p.remoteId), bad = mine.filter((p) => !p.remoteId);
      notes.push({ subject: `Autopost: ${bad.length ? (ok.length ? "posted on some platforms" : "NOT posted") : "posted"}, "${name(j)}"`,
        line: bad.length ? (ok.length ? "Posted on some platforms; the others failed. Post again in Admin → Autopost → Videos tries only the failed ones." : "Posting failed. It is tried again by itself within the day, or use Post again in Admin → Autopost → Videos.")
          : "Posted successfully. Its video file is deleted from our storage now (the platforms keep their own copy).",
        rows: mine.map((p) => `${PLATFORM[p.platform] ?? p.platform}: ${p.remoteId ? "posted" : `failed (${String(p.error || "").slice(0, 160)})`}`) });
    }
  }
  return notes;
}

/** the notes emailed to every admin (never throws: an email is never why a run fails) */
export async function mailAutopostNotes(notes: AutopostNote[]) {
  if (!notes.length) return;
  try {
    const to = await adminEmails(), link = `${siteUrl()}/admin`;
    const { heading, para, button } = mailParts;
    for (const n of notes) {
      const html = frame(n.line, heading(n.subject.replace(/^Autopost: /, "")) + para(n.line) + n.rows.map((r) => para(r)).join("") + button("Open Admin → Autopost", link));
      const text = `${n.subject}\n\n${n.line}\n\n${n.rows.join("\n")}\n\nAdmin: ${link}\n`;
      for (const a of to) await sendMail(a, n.subject, text, html);
    }
  } catch (e) { console.warn(`autopost email not sent: ${(e as Error).message}`); }
}
