# Beat Sync redesign + big clips without a hang (2026-12-08)

## 1. The owner's request (2026-12-08)

> "Main home page ka design thik hai, same design Android par bhi karo. Beat sync par click kelya nantar sagale page che
> design export page tak: trending, animated, Android, webapp mobile ani webapp desktop asa pahije."

- **Home on Android** = the website's home (as it is now), same look, same sections.
- **Every screen of the Beat Sync flow**, from the tap on Beat Sync to the export: one design, trendy 2026, animated.
- **Three places, the same design:** Android app, website on a phone, website on a computer.
- Everything the flow can do today stays (song, adjust, clips, In my order, Ask Shubix, credits, drafts, export choices).

## 2. The screens (from the tap on Beat Sync to the export)

| # | Screen | Website (desktop / phone) | Android app |
|---|--------|---------------------------|-------------|
| 0 | Home → Beat Sync tile | `app/page.tsx`, `HomeStory.tsx` | `app/index.tsx`, `HomeHero.tsx` |
| 1 | Intro ("Create a Beat Reel", 4 checks) | `components/studio/flow.ts` step `intro` | `app/create/[kind].tsx` `FlowIntro` |
| 2 | Music: add your song, recent songs, from a video | step `choose` | `FlowChoose` |
| 3 | Adjust music: the part, the length, match my clips | step `adjust` | `FlowAdjust` |
| 4 | Clips: add, order (In my order / Mix), format, opening text, advice, credits line | step `clips` | `FlowClips` |
| 5 | Make my Reel: the popup and the making screen (named stages, real %) | step `analyse` + popup | making screen |
| 6 | Editor: preview, shots strip, change song part / swap a shot / text / looks, Ask Shubix | `studio/engine.ts` editor | `app/editor.tsx`, `EditorParts.tsx` |
| 7 | Export: quality, watermark, with/without song, progress, done + share | export sheet (`engine.ts`) | `ExportScreen.tsx` |

## 3. What "trendy, animated" means here (from the 2026 mockups already approved)

- The mockup canvas's look: Bricolage headings, gold/aurora accents, glass cards, round buttons, gold chips
  (`app/sx.css`, tokens in `Shared/ui-core/tokens.json`, Android has the same tokens).
- Motion: rise on scroll, shimmer skeletons while reading, the beat loader, the conic orb of Ask Shubix,
  smooth step changes (slide/fade), progress that moves with real work only.
- Plenty of readable text, no gray hover squares, no browser alerts (Toaster / ConfirmHost).
- Every text in English, हिंदी and मराठी (`texts.ts`, `texts-hi.ts`, `texts-mr.ts`, `studio-words.ts`).
- Messages never show paths, file names or system errors (`safeMessage`).

## 4. How it is done (same as the 2026 redesign)

1. **Mockups first** on the canvas (https://claude.ai/artifact/968EsMuXa5PYqDppm4n2jn): every screen above as
   desktop + phone (web) + Android, dark and light. The owner approves ("same to same").
2. **Build strictly to the mockups**, screen by screen, website and Android together (one change in both).
3. **qa first**, tested on a computer, an iPhone and an Android phone; then uat, then main (prod has live users).
4. Android needs a new build (APK / bundle) for its part; Play Store users get it only after the owner says so.

## 5. Where it stands

- Done before (2026-12-04): home, menus, desktop Beat/Photo/Copy flow laid out as the mockups, making screen, Look chips,
  Smooth slow motion switch, Android home hero/tiles, Android tokens. Not done: Android screen layouts of the flow,
  Bricolage on Android, editor + export redesign, Android done screen, hi/mr for the rest.
- 2026-12-08: new canvas row "Beat Sync: from the tap to the export" (phone boards serve the website on a phone AND
  the Android app, the same design): 1 Start (`BeatIntro`), 2 Your song (`BeatMusic`: choose a song, a video's sound,
  recent songs, beats found live), 3 Adjust music (`BeatAdjust`: the part, sections, Match my clips, length),
  4 Your clips (`BeatClips`: ready / reading / couldn't read / big clip copying, In my order / Mix, format, opening
  text, credits line), 8 Exporting (`BeatExporting`: ring over the Reel, real stages, time left, Cancel), 7 Export on a
  computer (`ExportDesk`). Kept from before: Shubix AI (`PhoneBeatAI`, `BeatReelAI`), Making (`AppMaking`), Studio
  (`Studio`, `PhoneStudio`), Export sheet (`PopExport`), Reel ready (`AppDone`), Beat Reel on a computer (`BeatReel`).
  Correction: Shubix does have its own songs ("Shubix songs", Admin → Songs, `LibrarySongs` in the Android flow); they stay on the song screen.
- Next: the owner's OK on the boards, then the build (website phone + computer, Android) on qa.
- Next: mockup boards for screens 0-7 on all three, then the owner's OK, then the build.

## 6. Big clips without a hang (same day)

The owner's bar: ten 10 GB 4K 10-bit HDR clips on Android Chrome, iPhone Chrome and Safari: slow is fine, never a
hang, the Reel made right. Branch `fix/export-stream-storage` (commit `c55780e7`, pushed; PR into qa to be opened):

- The clips' copies and the exported Reel are written onto the device's disk (OPFS, through a worker:
  `FE/web-app/lib/disk/`), not into Blobs: an iPhone keeps Blobs in memory.
- The exported Reel is written piece by piece, its index still at the front (`fastStart: 'reserve'`).
- Clips over 1.5 GB are not copied into IndexedDB for drafts / a reload; the page says to add them again.
- Big clips are read one by one on a phone, the screen stays on while clips are read, the clips' sound kept small.
- Low storage is said before the work (website: a warning; Android: `freeSpace()`, stops first with a clear message).
- Not tested on a real phone yet. Out of our hands: the iPhone picker's own "Preparing…" for a 10 GB video, and the
  time 100 GB of footage takes to read on a phone (an hour or more; the page says so).

Gemini chat compared against: "Chrome Hang Solution" (the owner's Gemini, 2026-12-07). Everything there that fits Shubix
is in; left out on purpose: a 30-60 s clip limit (the owner wants none), chunked upload (Shubix uploads only finished
Reels), trimming without re-encoding (every Reel is re-drawn with its effects and texts).

## 7. Every popup and message in the flow (from the code, 2026-12-08)

Canvas boards: `FlowMap` (the whole journey left to right, each step with its popups and messages), `AndroidFlow`
(9 Android screens with the status bar, ← back, Android dialog, snackbar), `DeskSteps` (computer: steps rail, clips,
order bar, warnings), `Popups` (every popup: when, words, buttons; how one looks on computer / phone web / Android),
`Messages` (every toast: done / info / warning / error). Words are copied from `components/studio/engine.ts`,
`markup.ts` (web) and `app/create/[kind].tsx`, `app/editor.tsx`, `ExportScreen.tsx` (Android).

How a popup looks: computer = in the middle, buttons on the right; website on a phone = rises from the bottom, buttons
full width; Android = Android dialog, buttons on the right. Gold = main button, outlined = the other, red only to delete.
✕ / outside tap = nothing happens, nothing charged. Messages: computer bottom middle, phone web top, Android snackbar.

| Step | Popup (buttons) | Where |
|---|---|---|
| Open | Pick up where you left off? (Continue editing / Start a new Reel) | web |
| Open | Continue where you left off? (Continue / Start new) | Android |
| Clips, Back | Discard this Reel? (Discard Reel / Keep working) | both |
| Clips, 2+ added | bar: Tap your clips in the order they should play: 1, 2, 3… (Keep as is) | web |
| Make | Analysis not done (Continue / Not now / Discard Reel) | both |
| Make | A clip could not be read (Continue without it / Go back) | both |
| Make | Not enough clips (Add clips / Make a N s Reel) | both |
| Make | How should we make your Reel? (Shubix AI · N credits or Get Shubix AI / Free edit / Top up credits) | web |
| Make | Your first Shubix AI Reel is on us 🎉 · Shubix AI will edit this Reel (Use N credits) | web |
| Make | Not enough credits (Get more credits) · Your Shubix AI credits are used up (Get credits / Free edit) | web |
| Make | Not enough credits (Add more credits / Free edit or Go back) | Android |
| Make again | You changed your Reel (Make new Reel / Keep old Reel) | web |
| Make again | Make a new version? (Make new Reel · N credits / Open my last Reel) | Android |
| Making | Shubix AI is not available right now (Retry / Close) | web |
| Making | Your Reel could not be made (Retry / Close) | Android |
| Studio | A small change · free / Change the whole Reel (Make the change or Use N credits / Cancel) | web |
| Studio | Shubix AI is ready to make a professional Reel (Get a plan / Not now) · …ready, add credits (Add credits / Not now) | web |
| Studio | Delete this shot? (Delete / Cancel) | Android |
| Export | sheet: Quality 720p/1080p/4K, Frame rate 25/30/60, File name, Remove Watermark (Pro), Save to My Reels, Without the song (Export to phone / Export & save to My Reels) | both |
| Done | Reel Exported! (Share / Open Instagram / Download / Copy caption / Make another Reel / Back to your Reel) | both |

Differences between web and Android to decide in the build: the credits popups have different words and buttons, the
web has the order bar, Android asks before deleting a shot, Android says "Make a new version?" where web says "You
changed your Reel". The owner picks one wording for both.

## 8. Song and its part on one screen (owner, 2026-12-08)

> "Adjust music chi ji screen ahe ti Add your song madhe merged kar, so user ne audio add kela ki lagech to play,
> select karu shakto kiti sec pasun kiti paryant pahije."

Canvas board `SongPick` (Android + website on a phone, same design): A no song yet, B song just added (the card opens
in place with the gold window on Shubix's best part, Start / End with − / +, Play this part, Reel length), C playing
with the End handle moved (the length follows, 27 s → 32 s), D the same on the website on a phone. "Adjust music" stops
being its own screen; the song bar on the clips screen comes back here. Open questions for the owner: End snaps to the
nearest beat (recommended), and whether "Match the Reel to my clips" moves here.

Rule: the owner sees and approves the design before any app code changes (code started early was reverted, kept as
a patch outside the repo).

## 9. Canvas rearranged (owner, 2026-12-08)

The owner: no new board for each change; one Beat Sync section, each platform end to end, popups inside the flow
where they appear (a separate popups section confused). One platform pair at a time: Android + website on a phone
first, finalised, then the computer.

- Beat Sync section (where "Beat Reel" was): `BS-Android` and `BS-WebPhone`. Each is the flow left to right: Start,
  Your song (empty), Your song (part chosen: Adjust music merged in), Your clips, Making, Editor, Export, Exporting,
  Reel Exported!, and after each screen its scenarios on top of it: purple = popup (when, words, buttons), orange =
  warning / message. Popups that one platform does not have today are left out of that row.
- Removed: the old Beat Reel row, the scattered Beat boards, the separate Popups board, Messages, the computer row (the
  computer row is built and waits, after the phones are final).
- Changes from now on go into these boards. Built from scripts kept outside the repo (one source for both rows).

## 10. New design on its own link (owner, 2026-12-08)

The old redesign canvas (https://claude.ai/artifact/968EsMuXa5PYqDppm4n2jn) is back exactly as it was before
2026-12-08 (Beat Reel row restored, the day's Beat boards taken off). The new flow-by-flow design is a separate canvas:
**https://claude.ai/artifact/LoAgthhmnRU1tppnRxZMWA** ("Shubix flows"). One flow at a time, finalised before the next:
Beat Sync first, Android row and website-phone row; the computer row after those are final.
