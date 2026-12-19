import { useState, type ReactNode } from "react";
import { Box, Go, Txt, cx, pick } from "../tw";
import { useScreenKit, type Say } from "../screenKit";

/** "How was your Reel?" after an export, written ONCE for the website and the Android app: stars, what they liked (Home
 * may show it with their first name), what to make better (the team only). When it is asked, and that a Reel reviewed
 * once is not asked again, is each platform's (its ReviewPrompt.tsx), with its own window round it. */
export const REVIEW_LABEL = ["", "Bad", "Not great", "Okay", "Good", "Loved it"];
export const reviewKey = (reelId: string) => `review-sent:${reelId}`;
export interface ReviewApi {
  send: (r: { reelId: string; rating: number; comment: string; improvement: string }) => Promise<unknown>;
  /** it was sent: not asked again for this Reel */
  sent: (reelId: string) => void | Promise<void>;
  why: (e: unknown) => string;
}
export function useReview(api: ReviewApi, say: Say) {
  const [rating, setRating] = useState(0), [liked, setLiked] = useState(""), [better, setBetter] = useState("");
  const [busy, setBusy] = useState(false), [done, setDone] = useState(false), [error, setError] = useState("");
  return {
    rating, liked, setLiked, better, setBetter, busy, done, error,
    rate: (n: number) => { setRating(n); setError(""); },
    reset: () => { setRating(0); setLiked(""); setBetter(""); setDone(false); setError(""); },
    async send(reelId: string) {
      if (!rating) { setError(say("Tap the stars first.")); return false; }
      setBusy(true); setError("");
      try { await api.send({ reelId, rating, comment: liked.trim(), improvement: better.trim() }); await api.sent(reelId); setDone(true); return true; }
      catch (e) { setError(api.why(e)); return false; } finally { setBusy(false); }
    },
  };
}
export type ReviewState = ReturnType<typeof useReview>;

/** `star`: a star, drawn by the platform; `thanks`: under Thank you (the app: rate it on Google Play) */
export function ReviewBody({ say, review: r, send, close, star, thanks }: { say: Say; review: ReviewState; send: () => void; close: () => void; star: (on: boolean, size: number) => ReactNode; thanks?: ReactNode }) {
  const K = useScreenKit();
  if (r.done) return (
    <Box className="items-center gap-2 py-4">
      <Box className="flex-row gap-0.5">{[1, 2, 3, 4, 5].map((n) => <Box key={n}>{star(n <= r.rating, 26)}</Box>)}</Box>
      <Txt as="b" className="text-[17px] font-bold leading-[24px]">{say("Thank you!")}</Txt>
      <Txt className="text-center text-[13px] leading-[19px] text-muted">{say("Your review helps us make Shubix better.")}</Txt>
      {thanks}
    </Box>
  );
  return (
    <Box className="gap-3">
      <Box className="flex-row items-start justify-between gap-3">
        <Box className="min-w-0 flex-1">
          <Txt as="b" id="review-title" className="text-[17px] font-bold leading-[23px]">{say("How was your Reel?")}</Txt>
          <Txt className="mt-0.5 text-[12.5px] leading-[18px] text-muted">{say("Rate this Reel and tell us what you think.")}</Txt>
        </Box>
        <K.IconButton icon="close" label={say("Close")} plain onPress={close} />
      </Box>
      <Box className="items-center gap-1 py-1" label={say("Your rating")}>
        <Box className="flex-row gap-1">{[1, 2, 3, 4, 5].map((n) => (
          <Go key={n} role="radio" checked={r.rating === n} label={`${n} / 5`} onPress={() => r.rate(n)} className={cx("h-11 w-11 items-center justify-center rounded-full", pick("transition-transform hover:scale-110", ""))}>{star(n <= r.rating, 30)}</Go>
        ))}</Box>
        <Txt as="span" className="h-4 text-[12px] font-bold leading-[16px] text-muted">{r.rating ? say(REVIEW_LABEL[r.rating]) : ""}</Txt>
      </Box>
      <K.Field label={say("Your review")} hint={say("We may show it on our Home page with your first name.")}><K.TextArea value={r.liked} onChange={r.setLiked} maxLength={500} rows={3} placeholder={say("What did you like about Shubix?")} /></K.Field>
      <K.Field label={say("What should we make better?")} hint={say("Only our team reads this.")}><K.TextArea value={r.better} onChange={r.setBetter} maxLength={1000} rows={3} placeholder={say("Anything that was slow, missing or confusing")} /></K.Field>
      {r.error ? <Txt className="text-[12.5px] font-bold leading-[18px] text-danger">{r.error}</Txt> : null}
      <Box className="flex-row gap-2">
        <Box className="flex-1"><K.Button full variant="secondary" title={say("Not now")} onPress={close} disabled={r.busy} /></Box>
        <Box className="flex-1"><K.Button full title={say("Send review")} onPress={send} loading={r.busy} /></Box>
      </Box>
    </Box>
  );
}
