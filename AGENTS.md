<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Shubix: what to know before changing this repository

- **Layout.** Everything is in `shubix/` (a pnpm workspace): `FE/web-app` (Next.js, the website and its studio),
  `FE/mobile-app` (Expo, the Android app), `BE/api` (NestJS), `Shared/*` (packages both use). `folderStructure.md` and
  `shubix/docs/` say more.
- **Two engines make the Reel and must make it alike.** The website's is `FE/web-app/components/studio/engine.ts`; the
  Android app's is `FE/mobile-app/engine/brain/*.ts`, the same logic with `ES.` / `EH.` in front of its names. A change
  to how shots are picked, cut or styled goes into both.
- **One copy of the shared packages.** `core`, `validations`, `types`, `utils`, `video-engine` and `ui-core` live only in `Shared/*`;
  the app links them (`@mobile/*` in `FE/mobile-app/package.json`, 2026-12-19). Never copy one back into
  `FE/mobile-app/shared`; `FE/web-app/tests/shared-copies.test.ts` fails if one returns.
- **One UI for the website and the app (`Shared/ui`).** Screens are moving there one page at a time (Home first);
  the website's look is the master. Write them with `Shared/ui/src/tw.tsx` (Box, Txt, Go, Grid, Row and Tailwind
  classes): plain HTML with Tailwind on the website (server HTML, SEO), React Native with NativeWind in the app. A
  look only one side has goes through `pick(web, app)`; moving or painted parts and the data come from each platform's
  kit (`FE/web-app/lib/homeKit.tsx`, `FE/mobile-app/lib/homeKit.tsx`). Once a screen is shared, delete the
  platform's old copy of it.
- **Checks.** `npm run typecheck`, `npm test` in `shubix/`. CI (`.github/workflows/shubix-ci.yml`) runs only when
  started by hand, so run them before a pull request.
- **GitHub Actions minutes are limited (the repository is private).** Every workflow is started by hand and costs
  minutes from a monthly quota, so:
  - Never add a `push`, `pull_request` or `schedule` trigger to a workflow, and never push a branch only to set one off.
  - **Deploy website** (`deploy-cloudflare-web.yml`, ~2 min): once per batch of fixes, not after each fix. Test what
    can be tested on the laptop first, then deploy the batch to `qa`.
  - **Deploy to Cloudflare / Deploy Autopost**: only when the API or Autopost code changed.
  - **Shubix CI**: run its checks on the laptop first (`npm run typecheck`, `npm test` in `shubix/`); start it on
    GitHub only when the owner asks or before a release, and prefer its short "checks" job over the long ones.
  - **Android Play bundle / Android test APK**: the owner starts these. Before telling the owner a bundle can be made,
    make sure the Android app's typecheck and tests pass on the laptop (`FE/mobile-app`).
  - Never start a workflow on `uat` or `main` without the owner's yes.
- **Beats.** A change to `Shared/core/src/engine/studio/song.ts` is measured with the beat benchmark before and after
  (`FE/web-app/scripts/studio-beats/README.md`); its results are kept in `baseline.json`.
- **The edit's own review.** `Shared/video-engine/src/review.ts` scores a finished edit and both engines act on it
  (`Shared/video-engine/README.md`). `FE/mobile-app/tests/edit-repairs.test.ts` runs the Android engine with no page.
- **Branches.** Work goes `qa` -> `uat` -> `main` (`shubix/docs/environments.md`). QA and UAT take real payments
  (live Cashfree keys).
