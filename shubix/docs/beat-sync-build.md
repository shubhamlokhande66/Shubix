# Beat Sync: building the new design (from 2026-12-09)

The design is the Beat Sync canvas (https://claude.ai/artifact/LoAgthhmnRU1tppnRxZMWA): 9 phone boards (Android and the
website on a phone share one design) and 15 computer boards. The owner approved it on 2026-12-09. Every screen, popup and
message is built to match it, in this order, one pull request to `qa` each, tested on `qa` before the next.

## What is shared and what is not

| Shared (one copy, both apps) | Where |
|---|---|
| Every popup and message's words, the steps, the cost and chat lines, the clip count, Auto song length | `Shared/core/src/lib/beat-sync.ts` (copy in `FE/mobile-app/shared`) |
| Colours, corners (button 14, chip 10, badge 8), type | `Shared/ui-core/src/tokens.json` |
| How the Reel is made (shots, cuts, the beat) | the two engines, kept alike (AGENTS.md) |
| The chat with Shubix AI | one API endpoint in `BE/api`, both apps call it |

| Different, by need | Why |
|---|---|
| Drawing: React DOM on the website, React Native on Android | different platforms |
| Picking files, drag and drop (computer only), the share sheet | platform APIs |
| Export (WebCodecs on the website, the Kotlin renderer on Android) | already separate, stays so |

## Order

1. Shared base: words, rules, tokens (this branch, first commit).
2. Website, phone and computer from one set of React components (`FE/web-app/components/beat/*`), behind a switch so
   live users keep the old flow until it passes on `qa`: Start, Your song (and its chat), Your clips (2-row box, AI strip,
   How to make it), Making your Reel. Then the popups and messages of those screens.
3. Website editor (5 tracks, play row, tools, panels, right-click on a computer), then Export, Exporting, Reel Exported,
   the rating popup.
4. Chat with Shubix AI: the API endpoint (credits per message, nothing taken for a message not understood or while
   offline), then the chat sheet in both apps.
5. Android, the same screens in the same order.

## Rules while building

- React 19: the React Compiler on the new components (`"use memo"`, annotation mode, so old pages are untouched),
  `<Activity>` to keep a step's state when moving between steps, `useOptimistic` for the chat, `useDeferredValue` for long
  clip lists, `startTransition` for step changes. No new dependency where the platform already has it.
- Fast: heavy work stays in the engine and workers; screens only draw. Lists of clips render a fixed 2-row box.
- No file names, paths or system errors in the UI.
