/** Beat Sync's looks (the Beat Sync canvas, approved 2026-12-09), as Tailwind classes: phones first, `lg:` at 1024 px and
 * wider (the side panel and the steps show, the bottom bar goes). Corners: buttons 14, chips 10, badges 8; nothing is a
 * pill. Colours are the screens' own tokens (--bx-*), set on the root for the dark look and the light one.
 *
 * The studio's old styles (components/studio/studio.css) are not in Tailwind's layers, so they win over a plain utility:
 * anything they also style (headings, the studio's own parts moved in here: recent songs, clip cards, the chat box) is
 * given with `!`. The animations' keyframes are in app/globals.css (bx…). */

const DARK =
  "[--bx-bg:#0a0910] [--bx-fg:#f6f3ec] [--bx-muted:rgba(246,243,236,.62)] [--bx-dim:rgba(246,243,236,.45)] " +
  "[--bx-card:rgba(255,255,255,.05)] [--bx-soft:rgba(255,255,255,.08)] [--bx-line:rgba(255,255,255,.1)] [--bx-line2:rgba(255,255,255,.16)] [--bx-sheet:#17141f] " +
  "[--bx-gold:#ebc66e] [--bx-gold-rgb:235,198,110] [--bx-gold-grad:linear-gradient(120deg,#f5d88e,#d9a441)] [--bx-on-gold:#1a1405] " +
  "[--bx-teal:#2ee6b0] [--bx-red:#ff6b6b]";
// the site's light tokens (Shared/ui-core tokens.json: light, lightGradients.gold): a deep gold with white words
const LIGHT =
  "in-data-[theme=light]:[--bx-gold-rgb:143,96,12] in-data-[theme=light]:[--bx-gold-grad:linear-gradient(120deg,#a8791c,#8f600c_55%,#6a4607)] in-data-[theme=light]:[--bx-on-gold:#ffffff] " +
  "in-data-[theme=light]:[--bx-bg:#f7f3ec] in-data-[theme=light]:[--bx-fg:#17141f] in-data-[theme=light]:[--bx-muted:#4f4a5c] in-data-[theme=light]:[--bx-dim:#6b6577] " +
  "in-data-[theme=light]:[--bx-card:rgba(0,0,0,.035)] in-data-[theme=light]:[--bx-soft:rgba(0,0,0,.06)] in-data-[theme=light]:[--bx-line:rgba(0,0,0,.09)] in-data-[theme=light]:[--bx-line2:rgba(0,0,0,.18)] " +
  "in-data-[theme=light]:[--bx-gold:#8f600c] in-data-[theme=light]:[--bx-teal:#15803d] in-data-[theme=light]:[--bx-red:#c0262d] in-data-[theme=light]:[--bx-sheet:#ffffff]";

/** the screens' colours (dark, and the light look), for a screen drawn outside this page (the studio's Exporting and Reel Exported) */
export const TOKENS = `${DARK} ${LIGHT}`;
/** the whole window while making a Beat Reel (no site bar or side menu; studio popups and toasts stay above) */
export const ROOT = `fixed inset-0 z-[75] isolate overflow-y-auto overscroll-contain bg-[var(--bx-bg)] text-[var(--bx-fg)] font-[family-name:var(--font-body)] motion-reduce:[&_*]:animate-none! ${DARK} ${LIGHT}`;
/** on the studio's root while these screens cover its Create flow (it keeps running underneath), and while Making shows */
export const ROOT_ON = ["[&>.wrap]:hidden!", "[&>#fcrumbs]:hidden!", "[&>#chatfab]:hidden!"];
export const ROOT_MAKING = ["[&>[data-tasks]]:hidden!"];

/** soft glows: a gradient edge, not a live blur (an animated blur kept iPhones busy every frame); still on phones */
export const AURORA = "fixed inset-0 z-[-1] overflow-hidden pointer-events-none opacity-70";
const GLOW = "absolute rounded-full opacity-55 [mask-image:radial-gradient(circle,#000_0,rgba(0,0,0,.45)_38%,transparent_70%)] lg:animate-[bxdrift_18s_ease-in-out_infinite_alternate] lg:will-change-transform in-data-[theme=light]:opacity-[.16]";
export const GLOWS = [
  `${GLOW} w-[520px] h-[520px] bg-[#5b3df5] left-[-120px] top-[-160px]`,
  `${GLOW} w-[420px] h-[420px] bg-[#c2307a] right-[-100px] top-10 [animation-delay:-6s]`,
  `${GLOW} w-[380px] h-[380px] bg-[#8a6a20] left-[40%] top-[300px] not-in-data-[theme=light]:opacity-35 [animation-delay:-11s]`,
];

/* the screen: top bar, body (main and, on computers, the side panel), the bottom bar on phones */
export const SCREEN = "flex flex-col min-h-dvh";
export const TOP = "sticky top-0 z-5 flex items-center gap-3 h-[54px] px-3 before:content-[''] before:absolute before:inset-0 before:z-[-1] before:bg-[var(--bx-bg)] lg:h-[60px] lg:px-6 lg:gap-3.5 lg:border-b lg:border-[var(--bx-line)] lg:before:bg-[color-mix(in_srgb,var(--bx-bg)_70%,transparent)] lg:before:backdrop-blur-[14px]";
export const BACK = "size-[38px] rounded-xl grid! place-items-center bg-[var(--bx-soft)]!";
export const TITLE = "font-extrabold text-[17px] font-[family-name:var(--font-display)] lg:text-[21px]";
export const GROW = "flex-1";
export const BADGE = "flex-none inline-flex items-center h-6 px-2.5 rounded-lg font-extrabold text-[11.5px] bg-[rgba(var(--bx-gold-rgb),.14)] text-[var(--bx-gold)]";
export const STEPS = "hidden lg:flex gap-2 items-center m-0 p-0 list-none font-bold text-[12.5px]";
export const STEP = (st: "ok" | "on" | "") => `flex items-center gap-[7px] [&+li]:before:content-[''] [&+li]:before:w-7 [&+li]:before:h-0.5 [&+li]:before:rounded-[1px] [&+li]:before:bg-[var(--bx-line2)] [&+li]:before:mr-px ${st === "on" ? "opacity-100" : st === "ok" ? "opacity-85" : "opacity-50"}`;
export const STEP_N = (st: "ok" | "on" | "") => `size-[22px] rounded-[7px] grid place-items-center text-[11px] ${st === "on" ? "bg-[var(--bx-gold)] text-[var(--bx-on-gold)]" : st === "ok" ? "bg-[var(--bx-teal)] text-white" : "bg-[var(--bx-soft)]"}`;
export const BODY = "flex-1 flex min-h-0";
export const MAIN = "relative flex-1 min-w-0 flex flex-col gap-3 pt-1 px-4 pb-4 lg:py-[26px] lg:px-8 lg:gap-4 lg:has-[>.bx-start]:p-0! lg:has-[.bx-song]:px-[60px]! lg:has-[>.bx-add]:px-[60px]!";
export const SIDE = "hidden lg:flex flex-col gap-3.5 w-[360px] flex-none py-[26px] px-7 border-l border-[var(--bx-line)] bg-[rgba(255,255,255,.02)] in-data-[theme=light]:bg-[rgba(0,0,0,.025)]";
/** the Next / Make button stays in sight at the bottom of the side panel, however many clips */
export const SIDEBTN = "sticky bottom-0 z-2 grid gap-1.5 -mx-7 -mb-[26px] px-7 pt-3.5 pb-[calc(18px+env(safe-area-inset-bottom))] bg-[linear-gradient(transparent,var(--bx-bg)_22%)]";
export const FOOT = "sticky bottom-0 z-5 grid gap-1.5 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] bg-[linear-gradient(transparent,var(--bx-bg)_28%)] lg:hidden";
/** a phone: the steps as 4 thin bars under the top bar */
export const DOTS = "flex flex-none gap-1.5 lg:hidden";
export const DOT = (on: boolean) => `h-1 flex-1 rounded-sm ${on ? "bg-[var(--bx-gold)]" : "bg-[var(--bx-soft)]"}`;
export const PHONE = "lg:hidden";
export const DESK = "hidden lg:block";

/* words */
export const H = "mt-0.5 mb-0 font-extrabold text-[26px] font-[family-name:var(--font-display)] lg:text-[30px] max-lg:hidden!";
export const EYEBROW = "m-0 font-extrabold text-[11px] tracking-[.12em] uppercase text-[var(--bx-gold)]";
export const MUTED = "m-0 text-[13.5px] text-[var(--bx-muted)]";
export const MUTED_SM = "m-0 text-[11.5px] text-[var(--bx-muted)]";
export const GOLD = "text-[var(--bx-gold)]";
export const LINK = "font-extrabold! text-[var(--bx-gold)]! cursor-pointer";
export const UNDER = "m-0 text-center text-[11.5px] text-[var(--bx-dim)]";

/* buttons: 14 px corners, gold ones with dark words (white on gold could not be read); the bx-btn/gold names are markers
   (globals.css: the busy mark inside a gold button) */
const GOLD_BTN = "bg-[image:var(--bx-gold-grad)]! text-[var(--bx-on-gold)]! border-0! shadow-[0_10px_26px_-12px_rgba(var(--bx-gold-rgb),.7)] in-data-[theme=light]:shadow-[0_10px_24px_-14px_rgba(106,70,7,.6)]";
const OFF_BTN = "border! border-[var(--bx-line2)]! bg-[rgba(255,255,255,.08)]! text-[rgba(246,243,236,.45)]! shadow-none in-data-[theme=light]:bg-[rgba(0,0,0,.06)]! in-data-[theme=light]:text-[rgba(23,20,31,.4)]!";
const GHOST_BTN = "border! border-[var(--bx-line2)]! bg-transparent! text-[var(--bx-fg)]!";
export const BTN = (kind: "gold" | "off" | "ghost", size: "md" | "lg" | "sm" = "md") =>
  `bx-btn ${kind} inline-grid! place-items-center rounded-[14px]! font-extrabold! ${size === "lg" ? "h-[52px] w-full px-5 text-[16px]!" : size === "sm" ? "h-10 px-4 text-[14px]!" : "h-[46px] px-5 text-[15px]!"} ${kind === "gold" ? GOLD_BTN : kind === "off" ? OFF_BTN : GHOST_BTN}`;
export const CHIP = (on: boolean, h = "h-8") =>
  `${h} px-3 rounded-[10px] border font-bold text-[12.5px] inline-grid place-items-center ${on ? "bg-[rgba(var(--bx-gold-rgb),.16)]! border-[var(--bx-gold)]! text-[var(--bx-gold)]!" : "border-[var(--bx-line2)]"}`;
export const SWITCH = (on: boolean) =>
  `relative w-[46px] h-7 flex-none rounded-full! after:content-[''] after:absolute after:top-[3px] after:size-[22px] after:rounded-full after:transition-[left] after:duration-200 ${on ? "bg-[var(--bx-gold)]! after:left-[21px] after:bg-[var(--bx-on-gold)]" : "bg-[var(--bx-line2)]! after:left-[3px] after:bg-white"}`;

/* the moving equaliser */
export const BEATS = "inline-flex items-end gap-[3px]";
export const BEAT = (n: number) => // n from 1: every 2nd, 3rd and 5th bar out of step, the 3rd pink, the 5th violet
  `w-1 h-full rounded-[2px] origin-bottom animate-[bxeq_1s_ease-in-out_infinite] ${n % 5 === 0 ? "[animation-delay:-.15s] bg-[#8b6cff]" : n % 3 === 0 ? "[animation-delay:-.6s] bg-[#ff4f9a]" : n % 2 === 0 ? "[animation-delay:-.3s] bg-[var(--bx-gold)]" : "bg-[var(--bx-gold)]"}`;

/* Start: three Reels, the middle one in a gradient ring with a person (drawn scenes, no stock pictures) */
export const START = "bx-start flex flex-col gap-[22px] pt-2 lg:flex-1 lg:flex-row-reverse lg:items-center lg:gap-[50px] lg:py-10 lg:px-[70px] lg:w-full lg:max-w-[1280px] lg:mx-auto";
export const HERO = "relative h-[300px] w-[min(100%,330px)] mx-auto lg:w-[420px] lg:h-[470px] lg:flex-none lg:m-0";
const REEL = "relative aspect-[9/16] overflow-hidden isolate";
export const SIDE_REEL = (right: boolean) => `${REEL} rounded-[18px] absolute! top-[46px] w-[112px] animate-[bxfloat_6s_ease-in-out_infinite] lg:top-[70px] lg:w-[150px] ${right ? "right-0 rotate-[9deg] [animation-delay:.6s]" : "left-0 rotate-[-9deg]"}`;
export const RING = "absolute left-1/2 top-0 w-[162px] -ml-[81px] p-0.5 rounded-[26px] bg-[linear-gradient(135deg,#8b6cff,#ff4f9a,#ebc66e)] animate-[bxfloat_6s_ease-in-out_.3s_infinite] lg:w-[220px] lg:-ml-[110px]";
export const RING_REEL = `${REEL} rounded-[24px] border-4 border-[#12101b]`;
export const SCENE = {
  s1: "absolute inset-0 z-[-1] bg-[image:radial-gradient(60%_40%_at_50%_30%,#ffb86b,transparent),linear-gradient(180deg,#3b1f5e,#120a22_70%)]",
  s2: "absolute inset-0 z-[-1] bg-[image:radial-gradient(50%_35%_at_40%_40%,#2fd6f0,transparent),linear-gradient(180deg,#0e3a4f,#06121a)]",
  s3: "absolute inset-0 z-[-1] bg-[image:radial-gradient(55%_40%_at_60%_35%,#ff6fae,transparent),linear-gradient(180deg,#4a1030,#14060f)]",
};
export const PERSON = "absolute left-1/2 bottom-0 w-[62%] h-[58%] -translate-x-1/2 rounded-[48%_48%_0_0/38%_38%_0_0] bg-[linear-gradient(180deg,rgba(0,0,0,.15),rgba(0,0,0,.65))] before:content-[''] before:absolute before:left-1/2 before:top-[-30%] before:w-[46%] before:aspect-square before:-translate-x-1/2 before:rounded-full before:bg-[rgba(0,0,0,.45)]";
export const START_T = "grid gap-3.5 lg:flex-1 lg:gap-[18px]";
export const START_H1 = "m-0! font-extrabold! font-[family-name:var(--font-display)]! text-[30px]! leading-[1.1]! text-center lg:text-left lg:text-[52px]! lg:leading-[1.05]!";
export const CHECKS = "list-none m-0 p-0 grid gap-2 text-[14px] lg:gap-2.5 lg:text-[16px]";
export const CHECK = "flex items-center gap-2.5";
export const CHECK_MARK = "size-[18px] rounded-full grid place-items-center bg-[#2ee6b0] text-[#0a0910] text-[10px] font-black";

/* Add boxes (song and videos look the same) */
const ADD_BOX = "grid! justify-items-center content-center gap-1.5 w-full rounded-[22px]! border-2! border-dashed! border-[rgba(var(--bx-gold-rgb),.55)]! bg-[rgba(var(--bx-gold-rgb),.06)]! text-center! animate-[bxpulse_2.4s_ease-in-out_infinite]";
export const ADD = (busy: boolean) => `bx-add ${ADD_BOX} h-[186px] lg:max-w-[760px] ${busy ? "opacity-70 pointer-events-none" : ""}`;
export const ADD_B = "font-extrabold text-[19px] font-[family-name:var(--font-display)]";
export const ADD_SMALL = "text-[12.5px] text-[var(--bx-dim)] max-w-[260px]";
export const ADDIC = "size-[58px] rounded-full grid place-items-center bg-[var(--bx-gold)] text-[var(--bx-on-gold)] font-extrabold text-[30px]";
export const TAG = "mt-1 font-extrabold text-[11.5px] py-[5px] px-2.5 rounded-[9px] bg-[image:var(--bx-gold-grad)] text-[var(--bx-on-gold)]";
export const ROW = "flex! items-center gap-3 py-3! px-3.5! rounded-2xl! bg-[var(--bx-card)]! border! border-[var(--bx-line)]! text-left lg:max-w-[760px]";
export const ROW_TEXT = "flex-1 grid";
export const ROW_SMALL = "text-[11.5px] text-[var(--bx-dim)]";
export const VID = "size-[34px] rounded-[10px] grid place-items-center bg-[#25d366] text-[#0a0910]";

/** the recent songs (the studio's own list, moved in): one row a song (play, name and length, Use, ✕) */
export const RECENT =
  "lg:max-w-[760px] [&_.rsong[hidden]]:hidden! [&_.rmore]:justify-self-center! [&_.rmore]:py-1! [&_.rmore]:text-[13px]! [&_.rmore]:font-bold! [&_.rmore]:text-accent! [&_#recent:not([hidden])]:grid! [&_#recent:not([hidden])]:gap-2! " +
  "[&_#recent_.label]:font-bold! [&_#recent_.label]:text-[12.5px]! [&_#recent_.label]:text-[var(--bx-muted)]! [&_#recent_.label]:normal-case! [&_#recent_.label]:tracking-normal! " +
  "[&_#rlist]:grid! [&_#rlist]:grid-cols-1! [&_#rlist]:grid-flow-row! [&_#rlist]:auto-cols-auto! [&_#rlist]:overflow-visible! [&_#rlist]:gap-2! " +
  "[&_.rsong]:relative! [&_.rsong]:flex! [&_.rsong]:items-center! [&_.rsong]:gap-2.5! [&_.rsong]:w-auto! [&_.rsong]:min-w-0! [&_.rsong]:h-auto! [&_.rsong]:py-[9px]! [&_.rsong]:px-3! [&_.rsong]:rounded-2xl! [&_.rsong]:bg-[var(--bx-card)]! [&_.rsong]:border! [&_.rsong]:border-[var(--bx-line)]! [&_.rsong]:shadow-none! [&_.rsong]:animate-[bxrise_.5s_both]! " +
  "[&_.rplay]:size-9! [&_.rplay]:flex-none! [&_.rplay]:rounded-full! [&_.rplay]:grid! [&_.rplay]:place-items-center! [&_.rplay]:bg-none! [&_.rplay]:bg-transparent! [&_.rplay]:border! [&_.rplay]:border-[var(--bx-line2)]! [&_.rplay]:text-[var(--bx-fg)]! [&_.rplay_svg]:size-[13px]! " +
  "[&_.rn]:block! [&_.rn]:font-bold! [&_.rn]:text-[13.5px]! [&_.rn]:truncate! [&_.rd]:block! [&_.rd]:text-[11.5px]! [&_.rd]:text-[var(--bx-dim)]! " +
  "[&_.rpick]:flex-1! [&_.rpick]:min-w-0! [&_.rpick]:bg-none! [&_.rpick]:bg-transparent! [&_.rpick]:p-0! [&_.rpick]:text-left! [&_.rpick]:grid! [&_.rpick]:grid-cols-[minmax(0,1fr)_auto]! [&_.rpick]:grid-rows-[auto_auto]! [&_.rpick]:gap-x-3! " +
  "[&_.rpick_.rn]:col-start-1! [&_.rpick_.rn]:row-start-1! [&_.rpick_.rd]:col-start-1! [&_.rpick_.rd]:row-start-2! " +
  "[&_.rpick]:after:content-['Use']! [&_.rpick]:after:font-extrabold! [&_.rpick]:after:text-[13px]! [&_.rpick]:after:text-[var(--bx-gold)]! [&_.rpick]:after:col-start-2! [&_.rpick]:after:row-[1/3]! [&_.rpick]:after:self-center! [&_.rpick]:after:border-0! [&_.rpick]:after:bg-none! [&_.rpick]:after:p-0! [&_.rpick]:after:shadow-none! " +
  "[&_.rdel]:static! [&_.rdel]:flex-none! [&_.rdel]:size-[26px]! [&_.rdel]:grid! [&_.rdel]:place-items-center! [&_.rdel]:bg-none! [&_.rdel]:bg-transparent! [&_.rdel]:text-[var(--bx-dim)]! [&_.rdel]:shadow-none! [&_.rdel]:opacity-100!";

/* Shubix AI strip: gold, on every step */
export const AI = "flex items-center gap-2.5 py-[11px] px-3 rounded-[14px] bg-[linear-gradient(120deg,rgba(var(--bx-gold-rgb),.16),rgba(185,166,255,.12))] border border-[rgba(var(--bx-gold-rgb),.35)]";
export const AI_TEXT = "flex-1 min-w-0 grid";
export const AI_B = "text-[14px]";
export const AI_SMALL = "text-[11.5px] text-[var(--bx-muted)] leading-[1.35]";
export const AI_ICON = "size-[30px] flex-none rounded-[10px] grid place-items-center bg-[image:var(--bx-gold-grad)] text-[var(--bx-on-gold)] font-extrabold";
export const AI_CHAT = "flex-none h-8 px-3! rounded-[10px]! font-extrabold! text-[12.5px]! bg-[image:var(--bx-gold-grad)]! text-[var(--bx-on-gold)]!";

/* the song card */
export const SONG = "bx-song flex flex-col gap-[11px] p-3.5 rounded-[22px] border border-[rgba(var(--bx-gold-rgb),.45)] bg-[rgba(255,255,255,.04)] in-data-[theme=light]:bg-white animate-[bxrise_.6s_both] lg:max-w-[760px]";
export const SONG_HD = "flex items-center gap-2.5";
export const SONG_HD_TEXT = "flex-1 min-w-0 grid";
export const SONG_HD_B = "text-[15px] truncate";
export const SONG_HD_SMALL = "text-[12px] text-[var(--bx-dim)]";
export const DISC = "size-11 flex-none rounded-full bg-[image:radial-gradient(circle,#0a0910_0_6px,transparent_7px),conic-gradient(#ff4f9a,#8b6cff,#2fd6f0,#ebc66e,#ff4f9a)] animate-[bxspin_4s_linear_infinite]";
/** the waveform: our bars and window under the studio's own canvas, which stays on top, unseen, for tap and drag */
export const WV = "relative h-[70px]";
export const WAVE_CANVAS = "absolute inset-0 w-full h-full text-[var(--bx-gold)]";
export const WAVE_LIVE = "absolute inset-0 z-4 opacity-0 [&_canvas]:w-full! [&_canvas]:h-full! [&_canvas]:block!";
export const WIN = (auto: boolean) => `absolute top-0 bottom-0 z-2 rounded-xl border-2 border-[var(--bx-gold)] bg-[rgba(var(--bx-gold-rgb),.13)] animate-[bxglow_2.4s_ease-in-out_infinite] pointer-events-none transition-[left,width] duration-250 ${auto ? "border-dashed" : ""}`;
export const HANDLE = "absolute top-1/2 -left-2 w-3.5 h-[38px] -mt-[19px] rounded-[7px] bg-[var(--bx-gold)] grid place-items-center after:content-[''] after:w-0.5 after:h-4 after:rounded-[1px] after:bg-[#0a0910] after:opacity-60";
export const PLAYHEAD = "absolute -top-1 -bottom-1 z-3 w-0.5 -ml-px rounded-[1px] bg-[var(--bx-fg)] pointer-events-none";
export const DROP = "absolute -top-2 z-3 -translate-x-1/2 font-extrabold text-[9px] py-0.5 px-1.5 rounded-[5px] bg-[#b9a6ff] text-[#0a0910] pointer-events-none";
export const TM = "grid grid-cols-2 gap-2.5";
export const TBOX = "rounded-[14px] border border-[var(--bx-line2)] py-[7px] px-2.5 grid gap-[3px]";
export const TBOX_SMALL = "text-[10.5px] font-extrabold tracking-[.06em] uppercase opacity-60";
export const TBOX_ROW = "flex items-center justify-between min-h-[30px]";
export const TBOX_B = "font-extrabold text-[19px] font-[family-name:var(--font-display)]";
export const TBOX_BTN = "size-[30px] rounded-full! border! border-[var(--bx-line2)]! grid! place-items-center font-extrabold! disabled:opacity-35";
export const PLAYROW = "flex items-center justify-between gap-2.5";
export const PLAYROW_B = "text-[14px]";
export const AUTOROW = "flex items-center gap-2.5 py-2 px-2.5 rounded-[14px] bg-[rgba(var(--bx-gold-rgb),.1)]";
export const AUTOROW_TEXT = "flex-1 grid";
export const AUTOROW_SMALL = "text-[11.5px] font-medium text-[var(--bx-dim)]";
export const LENS = (dim: boolean) => `flex gap-1.5 ${dim ? "opacity-40" : ""}`;
export const LEN = (on: boolean) => `flex-1 h-[38px] rounded-xl! border! grid! place-items-center font-bold! text-[12.5px]! ${on ? "bg-[image:var(--bx-gold-grad)]! text-[var(--bx-on-gold)]! border-transparent!" : "border-[var(--bx-line2)]!"}`;
export const CUSTOM = "flex items-center gap-2 text-[13px] text-[var(--bx-muted)]";
export const CUSTOM_IN = "w-20 h-9 rounded-xl border border-[var(--bx-line2)] bg-[var(--bx-soft)] text-[var(--bx-fg)] px-2.5 font-bold text-[14px]";

/* Your clips */
export const SONGBAR = "flex! items-center gap-2.5 py-2! px-2.5! rounded-[14px]! bg-[var(--bx-card)]! border! border-[var(--bx-line)]! max-w-[560px] text-left";
export const SONGBAR_TEXT = "flex-1 min-w-0 grid";
export const SONGBAR_SMALL = "text-[11px] text-[var(--bx-dim)]";
export const CHANGE = "text-[12.5px] font-bold whitespace-nowrap text-[var(--bx-muted)]";
export const TABS = "grid grid-cols-3 p-1 rounded-[14px] bg-[var(--bx-soft)] max-w-[360px]";
export const TAB = (on: boolean) => `h-[30px] rounded-[11px]! grid! place-items-center font-bold! text-[13px]! ${on ? "bg-[image:var(--bx-gold-grad)]! text-[var(--bx-on-gold)]!" : ""}`;
/** the clip cards (the studio's own, moved in): 4 a row on phones, 6 on computers, a box 2 rows tall that scrolls */
export const CLIPS = (has: boolean) =>
  `relative [counter-reset:bxclip] ${has ? "grid grid-cols-4 gap-2 max-h-[244px] overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:var(--bx-gold)_transparent] pr-1 rounded-[14px] lg:grid-cols-6 lg:max-h-[400px]" : ""}`;
export const CLIP_CARDS =
  "contents [&>#clips]:contents! " +
  "[&_.clip]:relative! [&_.clip]:h-[118px]! lg:[&_.clip]:h-[196px]! [&_.clip]:rounded-[14px]! [&_.clip]:overflow-hidden! [&_.clip]:bg-[var(--bx-soft)]! [&_.clip]:[content-visibility:auto] [&_.clip]:[contain-intrinsic-size:auto_118px] [&_.clip]:[counter-increment:bxclip] " +
  "[&_.clip_.th]:absolute! [&_.clip_.th]:inset-0! [&_.clip_.th]:w-full! [&_.clip_.th]:h-full! [&_.clip_.th]:object-cover! [&_.clip_.cv]:absolute! [&_.clip_.cv]:inset-0! [&_.clip_.cv]:w-full! [&_.clip_.cv]:h-full! [&_.clip_.cv]:object-cover! " +
  // never a file name (safe UI messages); the studio's own number mark is not shown: the order number is drawn here
  "[&_.clip_.meta_.nm]:hidden! [&_.clip_.meta_canvas]:hidden! [&_.clip_.cnum]:hidden! " +
  "[&_.clip_.meta]:absolute! [&_.clip_.meta]:inset-x-0! [&_.clip_.meta]:bottom-0! [&_.clip_.meta]:pt-4! [&_.clip_.meta]:px-1.5! [&_.clip_.meta]:pb-1.5! [&_.clip_.meta]:bg-[linear-gradient(transparent,rgba(10,9,16,.85))]! [&_.clip_.meta]:text-white! [&_.clip_.meta]:font-bold! [&_.clip_.meta]:text-[10px]! [&_.clip_.meta]:leading-[1.3]! " +
  // (boards Desk-3 / Phone-2: a card says its state in words only, no badge)
  "[&_.clip_.clip-status]:hidden! " +
  "[&_.clip]:before:content-[counter(bxclip)]! [&_.clip]:before:absolute! [&_.clip]:before:z-3! [&_.clip]:before:left-1.5! [&_.clip]:before:top-1.5! [&_.clip]:before:h-5! [&_.clip]:before:min-w-5! [&_.clip]:before:px-[5px]! [&_.clip]:before:box-border! [&_.clip]:before:rounded-[7px]! [&_.clip]:before:grid! [&_.clip]:before:place-items-center! [&_.clip]:before:bg-[rgba(10,9,16,.7)]! [&_.clip]:before:text-white! [&_.clip]:before:font-extrabold! [&_.clip]:before:text-[10.5px]! " +
  "[&_.clip_.del]:absolute! [&_.clip_.del]:right-1.5! [&_.clip_.del]:top-1.5! [&_.clip_.del]:size-[22px]! [&_.clip_.del]:rounded-[7px]! [&_.clip_.del]:grid! [&_.clip_.del]:place-items-center! [&_.clip_.del]:bg-[rgba(0,0,0,.55)]! [&_.clip_.del]:text-white! " +
  "[&_.clip:has(.clip-status.is-failed)]:outline-solid! [&_.clip:has(.clip-status.is-failed)]:outline-[1.5px]! [&_.clip:has(.clip-status.is-failed)]:outline-[rgba(255,107,107,.7)]! [&_.clip:has(.clip-status.is-failed)]:-outline-offset-[1.5px]! [&_.clip:has(.clip-status.is-reading)_.th]:opacity-55!";
/** + Add more (a tile), or before any clip the big box: a phone's is the board's tall one (BS-Phone 2) */
export const ADDCLIP = (has: boolean) => has
  ? "h-[118px] lg:h-[196px] rounded-[14px]! border-[1.5px]! border-dashed! border-[rgba(var(--bx-gold-rgb),.6)]! bg-[rgba(var(--bx-gold-rgb),.06)]! grid! place-items-center font-extrabold! text-[12px]! text-[var(--bx-gold)]!"
  : `${ADD_BOX} h-[300px] lg:h-auto lg:min-h-[340px]`;
export const OPTS = "grid gap-2.5";
/** Your Reel's options (clip order, opening text): a box in the computer's side panel, one plain row on a phone (BS-Phone 2) */
export const REELBOX = (row: boolean) => row ? "flex items-center gap-1.5" : "grid gap-2.5 p-3 rounded-[14px] bg-[var(--bx-card)] border border-[var(--bx-line)]";
export const OPTROW = (row: boolean, last: boolean) => `flex items-center gap-1.5 text-[12.5px] ${row && last ? "flex-1 justify-end" : ""}`;
export const OPTROW_B = (row: boolean) => (row ? "text-[12.5px]" : "text-[13.5px]");
export const HOW = (side: boolean) => `grid gap-2 ${side ? "grid-cols-1" : "grid-cols-[1.25fr_1fr]"}`;
/** a way to make it, with its radio dot */
export const HOW_BTN = (on: boolean) =>
  `flex! gap-2 items-start py-[9px]! px-2.5! rounded-[14px]! border! text-left before:content-[''] before:size-[18px] before:flex-none before:mt-px before:rounded-full ${on ? "border-[var(--bx-gold)]! bg-[rgba(var(--bx-gold-rgb),.1)]! shadow-[inset_0_0_0_1px_var(--bx-gold)] before:border-[5px] before:border-[var(--bx-gold)]" : "border-[var(--bx-line2)]! bg-[var(--bx-card)]! before:border-2 before:border-[var(--bx-line2)]"}`;
export const HOW_B = "flex flex-wrap items-center gap-[5px] text-[13px]";
export const HOW_SMALL = "block mt-0.5 text-[11.5px] text-[var(--bx-muted)]";
export const HOW_EM = (free: boolean) => `not-italic font-extrabold text-[10px] py-0.5 px-1.5 rounded-md ${free ? "bg-[rgba(46,230,176,.18)] text-[var(--bx-teal)]" : "bg-[rgba(var(--bx-gold-rgb),.2)] text-[var(--bx-gold)]"}`;

/* Making your Reel */
export const MK_ACTS = (desk: boolean) => `grid gap-2 ${desk ? "grid-cols-[200px]" : ""}`;
export const MK_HEAD = "flex items-center gap-3.5 lg:gap-5";
export const MK_H = "my-0.5! font-extrabold! text-[22px]! font-[family-name:var(--font-display)]! lg:text-[32px]!";
/** the ring (board BS-Phone 4): gold progress round a dark circle with the Shubix scene, a soft gold glow turning round it */
export const MK_RING = "relative size-[92px] flex-none rounded-full grid place-items-center bg-[conic-gradient(#ebc66e_calc(var(--p)*1%),rgba(255,255,255,.08)_0)] in-data-[theme=light]:bg-[conic-gradient(var(--bx-gold)_calc(var(--p)*1%),rgba(0,0,0,.08)_0)] transition-[background] duration-400 before:content-[''] before:absolute before:-inset-1.5 before:rounded-full before:bg-[conic-gradient(transparent_0_80%,rgba(235,198,110,.6)_92%,transparent)] before:blur-[6px] before:animate-[busyspin_2.4s_linear_infinite] lg:size-[130px]";
export const MK_IN = "relative size-20 rounded-full overflow-hidden grid place-items-center bg-[#0a0910] lg:size-[114px]";
export const MK_SCENE = `${SCENE.s2} z-0! opacity-70`;
export const MK_SCAN = "absolute z-1 inset-x-0 h-[24%] bg-[linear-gradient(transparent,rgba(235,198,110,.35),transparent)] animate-[bxscan_2s_linear_infinite]";
export const MK_PCT = "relative z-2 text-white font-extrabold text-[22px] font-[family-name:var(--font-display)] [text-shadow:0_4px_20px_rgba(0,0,0,.6)] lg:text-[30px]";
export const STAGES = "list-none m-0 py-3 px-3.5 grid gap-[9px] rounded-2xl bg-[var(--bx-card)] border border-[var(--bx-line)] lg:py-4 lg:px-[18px] lg:gap-[11px] lg:max-w-[640px]";
export const STAGE = (st: "ok" | "now" | "wt") => `flex gap-2.5 text-[13.5px] ${st === "now" ? "items-start" : "items-center"} ${st === "wt" ? "text-[var(--bx-dim)]" : ""}`;
export const STAGE_MK = (st: "ok" | "now" | "wt") => `size-[22px] flex-none rounded-full grid place-items-center text-[12px] font-black ${st === "ok" ? "bg-[var(--bx-teal)] text-white" : st === "now" ? "border-2 border-[var(--bx-gold)] border-r-transparent animate-[busyspin_.9s_linear_infinite]" : "border-[1.5px] border-[var(--bx-line2)]"}`;
export const STNOW = "flex-1 grid gap-[5px]";
export const STNOW_SMALL = "text-[11.5px] text-[var(--bx-dim)]";
export const STNOW_BAR = "h-1 rounded-[2px] bg-[var(--bx-soft)] overflow-hidden";
export const STNOW_FILL = "block h-full bg-[var(--bx-gold)] transition-[width] duration-300";
export const TIPS = "grid gap-2 py-3 px-3.5 rounded-2xl bg-[linear-gradient(120deg,rgba(var(--bx-gold-rgb),.12),rgba(185,166,255,.08))] border border-[rgba(var(--bx-gold-rgb),.28)]";
export const TIP = "text-[13px] leading-[1.45] animate-[bxfade_.4s_ease]";
export const TIP_DOTS = "flex gap-[5px]";
export const TIP_DOT = (on: boolean) => `h-1.5 rounded-[3px] transition-[width] duration-200 ${on ? "w-4 bg-[var(--bx-gold)]" : "w-1.5 bg-[var(--bx-line2)]"}`;
export const MK_NOTE = "m-0 text-[11.5px] text-[var(--bx-muted)] text-center lg:text-left lg:text-[12.5px]";

/* Chat with Shubix AI: a sheet from the bottom on phones, the right-hand panel on computers */
export const AIFAB = "fixed z-8 right-4 bottom-[calc(88px+env(safe-area-inset-bottom))] h-[42px] px-[15px]! rounded-[14px]! flex! items-center gap-[7px] font-extrabold! text-[13.5px]! bg-[image:var(--bx-gold-grad)]! text-[var(--bx-on-gold)]! shadow-[0_10px_26px_rgba(0,0,0,.35),0_0_0_4px_rgba(var(--bx-gold-rgb),.18)] lg:right-[390px] lg:bottom-7";
export const SCRIM = "fixed inset-0 z-40 bg-[rgba(0,0,0,.55)] animate-[bxfade_.2s_ease] lg:hidden";
export const CHAT = "fixed z-41 inset-x-0 bottom-0 h-[min(78dvh,560px)] flex flex-col gap-2.5 pt-2 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] rounded-t-[22px] bg-[var(--bx-sheet)] text-[var(--bx-fg)] shadow-[0_-10px_40px_rgba(0,0,0,.5)] animate-[bxup_.28s_cubic-bezier(.2,.9,.25,1)] lg:sticky lg:z-2 lg:top-[60px] lg:self-start lg:w-[420px] lg:flex-none lg:h-[calc(100dvh-60px)] lg:min-h-[380px] lg:rounded-none lg:shadow-none lg:animate-none lg:py-[22px] lg:px-6 lg:border-l lg:border-[var(--bx-line)] lg:bg-[var(--bx-card)]";
export const GRAB = "w-10 h-1 mx-auto mb-0.5 flex-none rounded-[2px] bg-[var(--bx-line2)] lg:hidden";
export const CHAT_HD = "flex items-center gap-2.5 flex-none lg:flex-row-reverse";
export const CHAT_HD_B = "flex-1 text-center font-extrabold text-[17px] font-[family-name:var(--font-display)] lg:text-left lg:text-[11px] lg:tracking-[.12em] lg:uppercase lg:font-[family-name:var(--font-body)] lg:text-[var(--bx-gold)]";
export const X = "size-[34px] rounded-[10px]! grid! place-items-center bg-[var(--bx-soft)]! text-[14px]";
export const X0 = "w-[34px]";
export const CREDITS = "font-extrabold text-[10.5px] py-[3px] px-[7px] rounded-[7px] bg-[rgba(var(--bx-gold-rgb),.18)] text-[var(--bx-gold)]";
export const CHAT_AV = "size-[26px] flex-none rounded-[9px] grid place-items-center bg-[image:var(--bx-gold-grad)] text-[var(--bx-on-gold)] font-extrabold text-[13px]";
export const CHAT_HI = "flex gap-2 items-end max-w-[88%] m-0 flex-none";
const AI_BUBBLE = "rounded-[15px_15px_15px_5px] bg-[linear-gradient(120deg,rgba(var(--bx-gold-rgb),.16),rgba(185,166,255,.12))] border border-[rgba(var(--bx-gold-rgb),.3)]";
export const CHAT_HI_TEXT = `m-0 py-[9px] px-3 text-[13px] leading-[1.45] ${AI_BUBBLE}`;
/** the studio's own Ask Shubix box (moved in while the chat is open): its log, its field, its / commands */
export const ASK =
  "flex-1 min-h-0 flex flex-col " +
  "[&_#askbar]:flex-1! [&_#askbar]:min-h-0! [&_#askbar]:flex! [&_#askbar]:flex-col! [&_#askbar]:m-0! [&_#askbar]:p-0! [&_#askbar]:border-0! [&_#askbar]:bg-none! [&_#askbar]:bg-transparent! [&_#askbar]:shadow-none! " +
  "[&_.askbarhd]:hidden! [&_.askchips]:hidden! " +
  "[&_#askbody]:flex-1! [&_#askbody]:min-h-0! [&_#askbody]:flex! [&_#askbody]:flex-col! [&_#askbody]:gap-2.5! [&_#askbody]:p-0! [&_#askbody]:m-0! [&_#askbody]:bg-none! [&_#askbody]:bg-transparent! [&_#askbody]:border-0! [&_#askbody]:shadow-none! " +
  "[&_#askbar]:before:hidden! [&_#askbar]:after:hidden! [&_#chatlog]:before:hidden! [&_#chatlog]:after:hidden! [&_#askbody]:before:hidden! [&_#askbody]:after:hidden! " +
  "[&_#chatlog]:flex-1! [&_#chatlog]:min-h-0! [&_#chatlog]:overflow-y-auto! [&_#chatlog]:flex! [&_#chatlog]:flex-col! [&_#chatlog]:gap-[9px]! [&_#chatlog]:p-0! [&_#chatlog]:max-h-none! [&_#chatlog]:bg-none! [&_#chatlog]:bg-transparent! [&_#chatlog]:border-0! " +
  "[&_#chatlog_p]:max-w-[88%]! [&_#chatlog_p]:m-0! [&_#chatlog_p]:py-[9px]! [&_#chatlog_p]:px-3! [&_#chatlog_p]:text-[13px]! [&_#chatlog_p]:leading-[1.45]! [&_#chatlog_p]:text-[var(--bx-fg)]! " +
  "[&_#chatlog_p.ai]:rounded-[15px_15px_15px_5px]! [&_#chatlog_p.ai]:bg-[linear-gradient(120deg,rgba(var(--bx-gold-rgb),.16),rgba(185,166,255,.12))]! [&_#chatlog_p.ai]:border! [&_#chatlog_p.ai]:border-[rgba(var(--bx-gold-rgb),.3)]! " +
  "[&_#chatlog_p.me]:self-end! [&_#chatlog_p.me]:rounded-[15px_15px_5px_15px]! [&_#chatlog_p.me]:bg-[image:var(--bx-gold-grad)]! [&_#chatlog_p.me]:text-[var(--bx-on-gold)]! [&_#chatlog_p.me]:font-semibold! " +
  "[&_.askfield]:relative! [&_.askfield]:flex! [&_.askfield]:items-center! [&_.askfield]:gap-2! [&_.askfield]:p-0! [&_.askfield]:border-0! [&_.askfield]:bg-none! [&_.askfield]:bg-transparent! [&_.askfield]:shadow-none! " +
  "[&_#askin]:flex-1! [&_#askin]:min-w-0! [&_#askin]:h-11! [&_#askin]:rounded-[14px]! [&_#askin]:px-3.5! [&_#askin]:border! [&_#askin]:border-[var(--bx-line)]! [&_#askin]:bg-[var(--bx-soft)]! [&_#askin]:text-[var(--bx-fg)]! [&_#askin]:font-medium! [&_#askin]:text-[13.5px]! [&_#askin]:outline-none! [&_#askin:focus]:border-[var(--bx-gold)]! " +
  "[&_.askfield>button]:size-11! [&_.askfield>button]:rounded-[14px]! [&_.askfield>button]:grid! [&_.askfield>button]:place-items-center! [&_.askfield>button]:bg-[var(--bx-soft)]! [&_.askfield>button]:text-[var(--bx-fg)]! " +
  "[&_.askfield>button[type=submit]]:bg-[image:var(--bx-gold-grad)]! [&_.askfield>button[type=submit]]:text-[var(--bx-on-gold)]! [&_.askfield>button[hidden]]:hidden! " +
  // the studio's commands list (type /): above the box here, inside the chat (never over the site's top bar)
  "[&_.slashmenu.down]:top-auto! [&_.slashmenu.down]:bottom-[calc(100%+6px)]! [&_.slashmenu]:max-h-[min(176px,32dvh)]! [&_.slashmenu]:z-4! [&_.slashmenu]:overscroll-contain! " +
  "[&_.slashmenu]:bg-[var(--bx-sheet)]! [&_.slashmenu]:border-[var(--bx-line2)]! [&_.slashmenu]:text-[var(--bx-fg)]! [&_.slashmenu]:shadow-[0_14px_40px_-12px_rgba(0,0,0,.45)]! " +
  "[&_.slashmenu_button]:text-[var(--bx-fg)]! [&_.slashmenu_button]:rounded-[10px]! [&_.slashmenu_button.on]:bg-[rgba(var(--bx-gold-rgb),.14)]! [&_.slashmenu_button:hover]:bg-[rgba(var(--bx-gold-rgb),.14)]! [&_.slashmenu_small]:text-[var(--bx-muted)]!";
export const CHAT_CHIPS = "flex gap-1.5 overflow-x-auto [scrollbar-width:none] flex-none";

/* ---- Match a Reel's Style (the Match a Reel canvas, approved 2026-12-14) ---- */
/** the Reel being matched: a 9:16 card, gold edged */
export const REFREEL = "relative grid overflow-hidden aspect-[9/16] rounded-[16px] bg-black shadow-[0_0_0_2px_rgba(var(--bx-gold-rgb),.55),0_14px_36px_rgba(0,0,0,.45)] [&>i]:absolute [&>i]:inset-0";
/** its small picture in the bar over Your clips */
export const REFTHUMB = "relative flex-none w-[30px] h-[44px] overflow-hidden rounded-[7px] bg-black shadow-[0_0_0_1.5px_rgba(var(--bx-gold-rgb),.6)]";
/** a computer: drop the Reel here (phones: the button at the bottom) */
export const DROPREF = (drag: boolean) => `${ADD_BOX} h-[150px] max-w-[460px] max-lg:hidden! ${drag ? "outline-2 outline-dashed outline-[var(--bx-gold)] bg-[rgba(var(--bx-gold-rgb),.14)]!" : ""}`;
/** Style found: the Reel beside what was read */
export const STYLE = "flex gap-3.5 p-3.5 rounded-[22px] border border-[rgba(var(--bx-gold-rgb),.45)] bg-[rgba(255,255,255,.04)] in-data-[theme=light]:bg-white animate-[bxrise_.6s_both] lg:gap-6 lg:p-5 lg:max-w-[760px]";
export const STYLE_ROWS = "m-0 mt-1 grid gap-[5px] lg:gap-2";
export const STYLE_ROW = "flex items-baseline justify-between gap-3 text-[12.5px] pb-[5px] border-b border-[var(--bx-line)] last:border-0 lg:text-[14px]";
/** its texts and its song, under the style */
export const MATCH_PANEL = "grid gap-2.5 p-3 rounded-[14px] bg-[var(--bx-card)] border border-[var(--bx-line)] lg:max-w-[760px] [&>div]:justify-start";
export const TEXTROW = "flex items-baseline gap-2 py-2 px-2.5 rounded-[10px] bg-[var(--bx-card)] text-[13px]";
/** a line over Your song: its Reel had no song (orange), or another song was asked for */
export const MATCH_WARN = "m-0 py-2.5 px-3 rounded-[14px] text-[12.5px] font-bold text-[#ffb05c] bg-[rgba(255,150,60,.12)] border border-[rgba(255,150,60,.4)] lg:max-w-[760px]";
export const MATCH_INFO = "m-0 py-2.5 px-3 rounded-[14px] text-[12.5px] text-[var(--bx-muted)] bg-[var(--bx-card)] border border-[var(--bx-line)] lg:max-w-[760px]";
/** a choice: a sheet on phones, a dialog in the middle on computers */
export const POP_SCRIM = "fixed inset-0 z-[90] bg-[rgba(0,0,0,.6)] animate-[bxfade_.2s_ease]";
export const POP = "fixed z-[91] inset-x-0 bottom-0 grid gap-2.5 pt-2 px-4 pb-[calc(18px+env(safe-area-inset-bottom))] rounded-t-[22px] bg-[var(--bx-sheet)] text-[var(--bx-fg)] shadow-[0_-10px_40px_rgba(0,0,0,.5)] animate-[bxup_.28s_cubic-bezier(.2,.9,.25,1)] lg:inset-x-auto lg:bottom-auto lg:left-1/2 lg:top-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:w-[440px] lg:rounded-[22px] lg:p-6 lg:animate-[bxfade_.2s_ease]";
