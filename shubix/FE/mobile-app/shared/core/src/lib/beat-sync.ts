/** Beat Sync (the Beat Reel flow), the part both apps share: its steps, the words of every popup and message, and the
 * small rules the screens follow (how many clips are ready, what a Reel costs, what the chat costs). The website
 * (FE/web-app components/beat) and the Android app (FE/mobile-app components/beat) draw these themselves; only the
 * drawing differs. The words are the design's own (the Beat Sync canvas, 2026-12-09): change them here, never in a
 * screen. Example numbers ("10 credits", "1 credit a message") are placeholders the screens fill from the plan and
 * Admin; they never show as written.
 *
 * Copied to FE/mobile-app/shared/core/src/lib/beat-sync.ts (FE/web-app/tests/shared-copies.test.ts keeps them alike). */

export const BEAT_STEPS = ["song", "clips", "making", "edit"] as const;
export type BeatStep = (typeof BEAT_STEPS)[number];
export const STEP_NAMES: Record<BeatStep, string> = { song: "Your song", clips: "Your clips", making: "Making", edit: "Edit and export" };

/** how the Reel is made: Shubix AI (credits) or the Free edit (on the device, no credits) */
export type MakeHow = "ai" | "free";
/** Recent songs kept, the newest first: the website's and the Android app's one number (the app kept 8) */
export const RECENT_SONGS_MAX = 12;

export type ButtonKind = "primary" | "ghost" | "danger";
export interface PopupWords {
  /** when it opens (for people reading the code; never shown) */
  when: string;
  title: string;
  text: string;
  list: string[];
  /** a "you have / after" line: [left, right] */
  balance: [string, string] | null;
  /** first is the main action; on a phone they stack in this order, on a computer they sit in a row, main on the right */
  buttons: { label: string; kind: ButtonKind }[];
}
export type Tone = "info" | "warning" | "error" | "ok";
/** a message: it shows at the top and goes away by itself, no buttons (an Undo link at most) */
export interface MessageWords { when: string; text: string; tone: Tone }

export const BEAT_POPUPS = {
  "a-reel-was-left-half-way": { when: "A Reel was left half-way", title: "Pick up where you left off?", text: "\"[Reel name]\" is saved on this device with its song, clips and edits.", list: ["6 clips · 0:27", "Saved 2 h ago"], balance: null, buttons: [{"label": "Continue editing", "kind": "primary"}, {"label": "Start a new Reel", "kind": "ghost"}] },
  "a-song-that-can-t-be-read": { when: "The song file is broken or not a song", title: "We couldn't read this song", text: "The file may be broken or not a song. Try another MP3, M4A or WAV file.", list: [], balance: null, buttons: [{"label": "Choose another song", "kind": "primary"}, {"label": "Close", "kind": "ghost"}] },
  "the-song-is-too-short": { when: "The song is under 10 s", title: "This song is too short", text: "It is 6 s long. A Beat Reel needs a song of at least 10 s.", list: [], balance: null, buttons: [{"label": "Choose another song", "kind": "primary"}, {"label": "Close", "kind": "ghost"}] },
  "the-video-has-no-sound": { when: "Song from a video: the video has no sound", title: "This video has no sound", text: "Pick a video with music in it, or add a song file.", list: [], balance: null, buttons: [{"label": "Choose another video", "kind": "primary"}, {"label": "Close", "kind": "ghost"}] },
  "no-clear-beat": { when: "Shubix finds no clear beat in the song", title: "No clear beat in this song", text: "Shubix will cut on a steady rhythm instead. For the best Reel, pick a song with a strong beat.", list: [], balance: null, buttons: [{"label": "Use it anyway", "kind": "primary"}, {"label": "Choose another song", "kind": "ghost"}] },
  "chat-with-no-credits-left": { when: "A chat message is sent with 0 credits", title: "Chatting with Shubix AI uses credits", text: "Each message uses 1 credit and you have 0. Add credits or pick a plan to keep chatting.", list: [], balance: null, buttons: [{"label": "Add credits", "kind": "primary"}, {"label": "Not now", "kind": "ghost"}] },
  "back-or-with-a-song-or-clips-in": { when: "Back or ✕ with a song or clips in", title: "Discard this Reel?", text: "Your song, clips and progress for this Reel will be removed.", list: [], balance: null, buttons: [{"label": "Discard Reel", "kind": "danger"}, {"label": "Keep working", "kind": "ghost"}] },
  "reading-was-stopped-before-make": { when: "Reading was stopped before Make", title: "Analysis not done", text: "Your clips' analysis did not finish.", list: [], balance: null, buttons: [{"label": "Continue", "kind": "primary"}, {"label": "Not now", "kind": "ghost"}, {"label": "Discard Reel", "kind": "ghost"}] },
  "a-clip-is-broken": { when: "A clip is broken", title: "A clip could not be read", text: "It is left out of your Reel. No credits were used.", list: [], balance: null, buttons: [{"label": "Continue without it", "kind": "primary"}, {"label": "Go back", "kind": "ghost"}] },
  "too-little-good-video": { when: "Too little good video", title: "Not enough clips", text: "Your clips have 12 s of good video. Your Reel is 27 s. No credits were used.", list: [], balance: null, buttons: [{"label": "Add clips", "kind": "primary"}, {"label": "Make a 12 s Reel", "kind": "ghost"}] },
  "choose-how-no-shubix-ai-in-the-plan": { when: "Choose how · no Shubix AI in the plan", title: "How should we make your Reel?", text: "Shubix AI needs 10 credits a Reel and you have 4: on the Editor and Pro plans, or with credits. The Free edit makes it now on your phone, with no credits.", list: [], balance: null, buttons: [{"label": "Get Shubix AI", "kind": "primary"}, {"label": "Free edit", "kind": "ghost"}, {"label": "Top up credits", "kind": "ghost"}] },
  "free-plan-the-first-reel": { when: "Free plan · the first Reel", title: "Your first Shubix AI Reel is on us 🎉", text: "You have 10 credits: enough for one Shubix AI Reel. It finds your best moments, puts the transitions on the beat and adds pro colour.", list: ["The best moments of every clip", "Trendy transitions and effects on the beat", "Pro colour and framing"], balance: null, buttons: [{"label": "Use 10 credits", "kind": "primary"}] },
  "shubix-ai-about-to-run": { when: "Shubix AI about to run", title: "Shubix AI will edit this Reel", text: "It uses 10 credits for this Reel. A new Reel after changing it uses credits again.", list: [], balance: ["You have 40", "After: 30"], buttons: [{"label": "Use 10 credits", "kind": "primary"}] },
  "too-few-credits": { when: "Too few credits", title: "Not enough credits", text: "Shubix AI needs 10 credits for this Reel and you have 4. Make it now with the Free edit (no credits), or get credits for Shubix AI.", list: [], balance: null, buttons: [{"label": "Get credits", "kind": "primary"}, {"label": "Free edit", "kind": "ghost"}] },
  "made-before-song-or-clips-changed": { when: "Made before, song or clips changed", title: "You changed your Reel", text: "Your song or clips are different now. Make a new Reel with these changes? Keeping the old Reel changes nothing and uses no credits.", list: [], balance: null, buttons: [{"label": "Make new Reel", "kind": "primary"}, {"label": "Keep old Reel", "kind": "ghost"}] },
  "cancel-back-or-before-shubix-ai-starts": { when: "Cancel, Back or ✕ before Shubix AI starts", title: "Stop making your Reel?", text: "Your song and clips stay as they are. No credits have been used yet.", list: [], balance: null, buttons: [{"label": "Keep making", "kind": "primary"}, {"label": "Stop", "kind": "ghost"}] },
  "cancel-back-or-while-shubix-ai-works": { when: "Cancel, Back or ✕ after credits are used", title: "Stop now? Your credits will not come back", text: "Shubix AI has started: 10 credits are already used. If you stop now, they are not returned and the Reel is not made.", list: [], balance: ["Credits used", "10 · not returned"], buttons: [{"label": "Keep making", "kind": "primary"}, {"label": "Stop and lose 10 credits", "kind": "danger"}] },
  "no-internet-while-shubix-ai-works": { when: "The internet drops while Shubix AI makes the Reel", title: "No internet", text: "Shubix AI needs the internet. Your Reel waits here and goes on when you are back online. No extra credits are used.", list: [], balance: null, buttons: [{"label": "Try again", "kind": "primary"}, {"label": "Make it with the Free edit", "kind": "ghost"}] },
  "making-failed": { when: "Making failed", title: "Shubix AI is not available right now", text: "Our team is working on it. Please try again in a little while. No credits were used.", list: [], balance: null, buttons: [{"label": "Retry", "kind": "primary"}, {"label": "Close", "kind": "ghost"}] },
  "delete-a-shot": { when: "Delete a shot", title: "Delete this shot?", text: "", list: [], balance: null, buttons: [{"label": "Delete", "kind": "danger"}, {"label": "Cancel", "kind": "ghost"}] },
  "a-new-song-added": { when: "A new song added in the editor", title: "Cut your shots on the new beats?", text: "Shubix can move every cut onto the beats of the new song. Your text, photos and sounds stay.", list: [], balance: null, buttons: [{"label": "Cut on the new beats", "kind": "primary"}, {"label": "Keep my cuts", "kind": "ghost"}] },
  "a-locked-tool-tapped": { when: "A tool not in the plan tapped", title: "This isn't in your current plan.", text: "[Tool name] is in a bigger plan. Everything else in the editor still works.", list: [], balance: null, buttons: [{"label": "See plans", "kind": "primary"}, {"label": "Not now", "kind": "ghost"}] },
  "ask-shubix-a-free-change-left": { when: "Ask Shubix · a free change left", title: "A small change · free", text: "Shubix changes only the shots you named; the rest stays as it is. Your plan has 3 free changes per Reel: this one is free, 2 more free after it.", list: [], balance: null, buttons: [{"label": "Make the change", "kind": "primary"}, {"label": "Cancel", "kind": "ghost"}] },
  "ask-shubix-free-changes-used": { when: "Ask Shubix · free changes used", title: "Change the whole Reel", text: "Shubix plans the whole Reel again with what you asked. The 3 free changes for this Reel are used, so this uses 5 credits. If it fails, no credits are used; Undo is free but does not give them back.", list: [], balance: ["You have 40", "After: 35"], buttons: [{"label": "Use 5 credits", "kind": "primary"}, {"label": "Cancel", "kind": "ghost"}] },
  "free-plan-asks-shubix-ai": { when: "Free plan asks Shubix AI", title: "Shubix AI is ready to make a professional Reel", text: "Shubix AI edits your Reel from your own words, like a pro editor. It needs the Editor or Pro plan (or credits). Get one now and it starts right away.", list: ["Changes anything you ask, in your own words", "Picks the best moments of every clip", "Captions and pro colour, automatically"], balance: null, buttons: [{"label": "Get a plan", "kind": "primary"}, {"label": "Not now", "kind": "ghost"}] },
  "a-change-costs-more-than-the-balance": { when: "A change costs more than the balance", title: "Shubix AI is ready, add credits", text: "This change needs 5 credits and you have 2. Add credits or move to a bigger plan, and Shubix AI makes it right away.", list: [], balance: null, buttons: [{"label": "Add credits", "kind": "primary"}, {"label": "Not now", "kind": "ghost"}] },
  "close-the-editor": { when: "✕ at the top of the editor", title: "Leave the editor?", text: "Your Reel is saved as a draft. Open it any time from My Reels.", list: [], balance: null, buttons: [{"label": "Keep editing", "kind": "primary"}, {"label": "Leave", "kind": "ghost"}] },
  "plan-lacks-a-feature-used": { when: "Plan lacks a feature used", title: "Your Reel uses features your plan does not include", text: "They are taken out when you export.", list: [], balance: null, buttons: [{"label": "Take them out and export", "kind": "primary"}] },
  "making-failed-reason": { when: "Making failed, with a reason", title: "Your Reel could not be made", text: "", list: [], balance: null, buttons: [{ "label": "Retry", "kind": "primary" }, { "label": "Close", "kind": "ghost" }] },
} satisfies Record<string, PopupWords>;
export type BeatPopup = keyof typeof BEAT_POPUPS;

export const BEAT_MESSAGES = {
  "no-internet": { when: "No internet", text: "No internet. Your clips are read on this device, so nothing stops. Shubix AI needs the internet to make the Reel.", tone: "warning" },
  "no-internet-in-the-chat": { when: "No internet in the chat", text: "No internet. Your message is sent when you are back online. No credit is used until then.", tone: "warning" },
  "a-heavy-video-added-4k-hdr-60-fps": { when: "A heavy video added (4K, HDR, 60 fps)", text: "4K video found. Making a smooth copy so it plays without lag…", tone: "info" },
  "big-or-long-clips-added": { when: "Big or long clips added", text: "Big clips (24 GB): this can take an hour or more on a phone. Keep this page open and the screen on; nothing is lost if it takes long.", tone: "warning" },
  "device-short-of-space": { when: "Device short of space", text: "Low storage: this needs about 3.2 GB and about 1.1 GB is free. Free some space on your device so it does not stop halfway.", tone: "warning" },
  "the-same-clip-added-twice": { when: "The same clip added twice", text: "Same clip already added, removed", tone: "info" },
  "a-shot-tool-used": { when: "A shot tool used", text: "Applied to this shot", tone: "info" },
  "a-tool-can-t-be-used-here": { when: "A tool can't be used here", text: "Keep at least a small moment on each side of the split.", tone: "info" },
  "the-last-shot-deleted": { when: "The last shot deleted", text: "A Reel needs at least one shot.", tone: "info" },
  "text-at-the-very-end": { when: "Text at the very end", text: "There is not enough time left in this Reel for a text overlay.", tone: "info" },
  "shubix-is-changing-the-reel": { when: "Shubix is changing the Reel", text: "Shubix is changing your Reel. You can edit again when it's done.", tone: "info" },
  "phone-short-of-space": { when: "Phone short of space", text: "Low storage: this needs about 900 MB and about 300 MB is free. Free some space on your device so it does not stop halfway.", tone: "warning" },
  "no-internet-when-saving": { when: "No internet when saving", text: "Saved on this device. It goes to My Reels when you are back online.", tone: "info" },
  "cancel-export-pressed": { when: "Cancel export pressed", text: "Export cancelled. Your Reel is still here.", tone: "info" },
  "export-failed": { when: "Export failed", text: "Export failed. Your draft is still saved. Try again when you are ready.", tone: "error" },
  "a-glitch-is-found-in-the-file": { when: "A glitch is found in the file", text: "Fixing a glitch in the video…", tone: "info" },
  "photos-not-allowed": { when: "Photos not allowed", text: "Allow Shubix to save to your Photos in the phone's settings.", tone: "warning" },
} satisfies Record<string, MessageWords>;
export type BeatMessage = keyof typeof BEAT_MESSAGES;

/** a clip on Your clips, as the screens show it */
export type ClipState = "ready" | "reading" | "copying" | "bad";
export interface ClipLine { state: ClipState; seconds: number }
export interface ClipSummary { total: number; ready: number; reading: number; bad: number; seconds: number }

/** "20 clips · 4:36 · 14 ready · 4 reading · 2 can't read": one pass, no copies (a phone with 30 clips redraws this often) */
export function summarizeClips(clips: readonly ClipLine[]): ClipSummary {
  const s: ClipSummary = { total: clips.length, ready: 0, reading: 0, bad: 0, seconds: 0 };
  for (const c of clips) {
    s.seconds += c.seconds;
    if (c.state === "ready") s.ready++;
    else if (c.state === "bad") s.bad++;
    else s.reading++;
  }
  return s;
}

/** m:ss, for clip and Reel lengths */
export const clock = (seconds: number) => {
  const t = Math.max(0, Math.round(seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** the line under Make: what it costs and what is left. A failed Reel never costs anything. */
export function makeLine(how: MakeHow, cost: number, balance: number, where: "phone" | "computer" | "device" = "device"): string {
  if (how === "free") return `Free · no credits · made on this ${where} in about a minute`;
  return `${plural(cost, "credit")} · you have ${balance} · a failed Reel costs nothing`;
}
export const makeButton = (how: MakeHow) => (how === "ai" ? "✦ Make with Shubix AI" : "Make with Free edit");

/** the chat with Shubix AI runs on the server, so each message costs credits (Admin sets how many);
 * a message Shubix did not understand costs nothing, and nothing is taken while offline */
export interface ChatCost { perMessage: number; balance: number }
export const canChat = (c: ChatCost) => c.balance >= c.perMessage;
export const chatLine = (c: ChatCost, place: "song" | "clips" | "editor") =>
  `${plural(c.perMessage, "credit")} a message · ` + (place === "song" ? "Shubix AI remembers this chat on Your clips and while making."
    : place === "clips" ? "your words are used when Shubix AI makes the Reel." : "a change to the Reel says its cost first.");

/** the suggestions under the chat box, by where the chat is open */
export const CHAT_SUGGESTIONS = {
  song: ["Start from the drop", "Use the intro", "Calm song part", "Shorter Reel"],
  clips: ["Fast and fun", "Calm and cinematic", "Zoom on the drop", "Slow-mo ending"],
  editor: ["Faster cuts", "Calmer start", "Warmer colours", "Shorter Reel"],
} as const;

/** what Auto (on by default) does to the song: it plays as long as the clips, never longer than the part chosen,
 * and the clips are never slowed to fill a long song (memory: Reel length follows footage) */
export function autoSongSeconds(clipSeconds: number, songPartSeconds: number): number {
  return Math.max(0, Math.min(clipSeconds, songPartSeconds));
}

/** lengths offered when Auto is off */
export const REEL_LENGTHS = [15, 30, 60] as const;

/** how many clips a phone shows before the box scrolls: 2 rows of 4 (6 on a computer) */
export const CLIP_ROWS = 2;
export const clipColumns = (computer: boolean) => (computer ? 6 : 4);

/** Making your Reel: its steps (the studio's task ids, in order), Shubix AI or the Free edit */
export const MAKING_STEPS = {
  ai: [["song", "Reading your song"], ["beats", "Checking every beat"], ["clips", "Preparing and analysing your clips"], ["ai", "Shubix AI editing your Reel"]],
  free: [["song", "Reading your song"], ["beats", "Finding every beat"], ["clips", "Cutting your clips on the beat"], ["ai", "Putting your Reel together"]],
} as const satisfies Record<MakeHow, readonly (readonly [string, string])[]>;
/** what to read while the Reel is made, one after another */
export const MAKING_TIPS = [
  ["Change it in your words.", "In the editor, chat with Shubix AI: \"make it faster\" or \"calmer start\"."],
  ["Post with the song as its own sound.", "Export \"Without the song\", then add the song in Instagram."],
  ["Want a shorter Reel?", "On Your song, switch Auto off and pick 15 s or 30 s."],
] as const;
/** Opening a saved Reel from My Reels (boards BS-Phone 10 / BS-Desk 17): a page as Crafting your Reel, not a popup */
export const OPEN_STEPS = [["find", "Finding your clips on this device"], ["song", "Reading your song"], ["clips", "Getting your clips ready"], ["edit", "Putting your edit back"]] as const;
/** a Manual edit Reel being put on the timeline */
export const OPEN_STEPS_MANUAL = [["clips", "Reading your clips"], ["edit", "Putting them on the timeline"]] as const;
export const OPEN_TIPS = [
  ["Your edit is safe.", "It opens exactly as you left it: shots, texts, music."],
  ["Big clips open faster next time.", "Shubix keeps their smooth copies on this device."],
  ["Change it in your words.", "In the editor, chat with Shubix AI: \"make it faster\"."],
] as const;
/** how far the whole Reel is, 0 to 100: each step counts the same, the one running by its own share. A step before the
 * one running is behind us, even when it was not needed (a song read before has no "done"); a running step that cannot
 * say how far it is (Checking every beat, Shubix AI) creeps on with its time (`at`, when it started; `now`), else counts
 * half, so the circle moves from the start and never jumps at the end */
export function makingPercent(steps: readonly string[], state: Record<string, { done: boolean; run: boolean; p: number | null; at?: number }>, now?: number): number {
  const running = steps.reduce((at, id, i) => (state[id]?.run && !state[id]?.done ? i : at), -1);
  let sum = 0;
  steps.forEach((id, i) => {
    const t = state[id];
    const creep = t?.at && now ? 0.9 * (1 - Math.exp(-Math.max(0, now - t.at) / 45_000)) : 0.5;
    sum += t?.done || i < running ? 1 : t?.run ? (t.p === null ? creep : Math.min(1, Math.max(0, t.p))) : 0;
  });
  return Math.round((sum / Math.max(1, steps.length)) * 100);
}
/** the time left for the whole Reel, from how long it has taken so far and how far it is ("" until it can say).
 * `guessing`: the step running cannot say how far it is (Shubix AI editing): its share of the circle only creeps on, so
 * the time would be a guess that stays at "about 5 s left" for half a minute (owner's phone, 2026-12-19): none is said */
export function makingLeft(elapsedSeconds: number, percent: number, guessing = false): string {
  if (guessing || percent < 5 || percent >= 100 || elapsedSeconds < 3) return "";
  const s = (elapsedSeconds * (100 - percent)) / percent;
  return s < 1.5 ? "almost done" : s < 60 ? `about ${Math.max(5, Math.round(s / 5) * 5)} s left` : `about ${Math.ceil(s / 60)} min left`;
}
/** a line the studio says about its work, without any file name in it (memory: safe UI messages) */
export const withoutFileNames = (t: string) => t.split(/\s*·\s*/)
  .map((part) => part.split(/\s+/).filter((w) => !/\.(mp4|mov|m4v|3gp|webm|mkv|avi|jpe?g|png|webp|heic|heif|gif|mp3|m4a|aac|wav|ogg|flac)$/i.test(w)).join(" "))
  .filter(Boolean).join(" · ").trim();
