# Autopost

A brand's daily short video: planned from what worked before, posted at its hour on Instagram (Reels), Facebook
(Page Reels) and YouTube (Shorts), measured after a day and a week, and learned from. It knows nothing about the
brand: a folder with `brand.json` says who it is, and the brand's own maker makes the video. No npm dependencies:
only the platforms' official APIs, over `fetch` (Node 20+).

## Safe by default

- `dryRun: true` until you set it to `false`: nothing is posted, every step says what it would have done.
- `mode: "approve"`: a video waits until someone approves it (`approve <job>`). `"auto"` posts without waiting.
- Never twice: a job is posted once per platform, and the final publish request is never retried.
- Caps: `maxPostsPerDay` per platform, and never more than half of what the platform allows (Instagram 50,
  Facebook 30, YouTube 100 a day).
- Captions are checked against each platform's limits (length, hashtags; Facebook Reels are 3-90 s).
- Secrets come only from the environment and are replaced by `***` in every log line.

## The secrets

| Name | What |
| --- | --- |
| `IG_USER_ID`, `IG_TOKEN` | the Instagram professional account's id and a token. New Meta apps get only "API setup with Unified login": a system user's token (`EAA…`, never ends; `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`), used on graph.facebook.com. An older "Instagram login" token (`IG…`, graph.instagram.com) is renewed by itself before its 60 days end and kept in the state |
| (server) `OPENAI_API_KEY` | each video's title, hook, caption, hashtags and on-screen points are written by the AI for that video (POST /api/autopost/words, it reads our last titles so none repeats); without it, brand.json's words |
| `FB_PAGE_ID`, `FB_PAGE_TOKEN` | the Page and a Page token with `pages_manage_posts`, `pages_read_engagement`, `read_insights`. With a system user's `IG_TOKEN` (EAA…) and the Page assigned to that user, `FB_PAGE_TOKEN` can stay empty: the Page's token is asked for with it |
| `AUTOPOST_API`, `AUTOPOST_KEY` | the brand's server (https://shubix.in) and the maker's key (the same value on the API server) |
| `PIXABAY_API_KEY`, `PEXELS_API_KEY` | free stock clips (pixabay.com/api/docs, pexels.com/api) |
| `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN` | a Google OAuth client and a refresh token with `youtube.upload` (and `youtube.readonly` for the numbers) |

A platform without its secrets is skipped.

## Commands (run in the brand's folder, or set `AUTOPOST_DIR`)

```
node ../../src/run.mjs plan                 # the next video's plan, from what worked
node ../../src/run.mjs make                 # the next planned video made by the brand's maker and kept (needs the server)
node ../../src/run.mjs approve <job>        # (or Admin → Autopost → Videos)
node ../../src/run.mjs publish              # approved videos whose hour has come
node ../../src/run.mjs collect              # numbers a day and a week after posting, and the scores
node ../../src/run.mjs report               # what was learned, in words
node ../../src/run.mjs ready <job> <https-url> <seconds> <title> [caption-file]   # a video made elsewhere
```

With `AUTOPOST_API` and `AUTOPOST_KEY` the state (jobs, posts) is kept on the brand's server, where the admin page
approves; without, in `state/state.json`. A write over a newer state (an approval made meanwhile) is merged, never redone,
so nothing is posted twice. The video must be at a public `https` address: Instagram and Facebook fetch it from there.

## Every day, by itself (.github/workflows/autopost.yml)

- **06:00 IST, make:** the plan; the song (the brand's own, Admin → Autopost → Songs: its mood suiting the topic,
  royalty-free first, the least used); the clips (the brand's own first, least used; then free Pixabay and Pexels clips
  for the topic); the brand's maker; the finish; the video kept on the server, waiting for approval.
- **13:10 and 19:10 IST, publish:** approved videos whose hour has come are posted, then the numbers are collected.
  A video not approved within a day of its hour is missed, not posted late.

## The kinds of video (a mix: `noRepeat` never lets the same kind or topic come twice in a row)

| kind | what |
| --- | --- |
| `before-after` | 4 raw clips (BEFORE), then the Reel (AFTER) |
| `app-demo` | the studio filmed at work (sped up), then the Reel it made |
| `copy-style` | one of the brand's own earlier videos beside Copy a Reel's copy of it on other clips |
| `tip` | a Reel with three tips on screen |
| `reel` | the Reel with its hook |

The words come from `brand.json`: `hooks` (by hook style), `kindHooks` (a kind's own), `captions` (by kind), `tips`.
A song that is not royalty-free (a film song saved from Instagram) is never posted on YouTube: a claim there stops
the channel earning. A CC BY song's credit line is added to the caption by itself.

## Shubix's maker (brands/shubix/maker/studio.cjs)

The Reel is made by the Shubix studio itself in Chrome (the website built and started beside it, as studio-e2e does):
the song, the clips, Generate, Export at 1080p; `--record` films the screen, `--ref` copies a Reel (Copy a Reel).

## How it learns

Every post is scored by its numbers after one day against the platform's usual (its median), with shares, saves and
comments counted heavier. Each choice in `brand.json` (`kind`, `hook`, `length`, `hour`, any you add) keeps the
scores of the videos that used it. The next plan takes the best option of each choice, carefully (few videos pull a
score toward the usual), and `explore` of the time the least tried one, so a good idea never tried is still found.

## Another brand

Copy `brands/shubix` to `brands/<name>`, change `brand.json` (id, hours, hashtags, link, choices, words), give it its
own secrets and its own maker (`maker`: a command given `[--record=dir] [--ref=video] <song> <out.mp4> <clip>...` whose
last line is JSON `{ ok, ... }`). Nothing in `src/` changes.

`npm test` runs the tests (Node's own runner, no install).

## Languages, voice, links, two a day (2026-11-30)

- **Languages**: `brand.json` `words.<lang>` (english, hinglish, marathi) and the learned choice `lang`. A hook is
  `"text"` or `{ "screen": "Roman letters", "say": "देवनागरी" }`: FFmpeg's drawtext cannot join Devanagari, the voice can.
- **Voice**: the hook is spoken over the first seconds (the song quieter under it) by the server's AI voice, Sarvam's
  Indian voices first (`POST /api/autopost/voice`, needs `SARVAM_API_KEY` on the API). No voice: the video still goes.
- **End card**: `words.<lang>.end` over the last 1.8 s.
- **Links**: `link` may hold `{src}`, filled at posting with `ap-<ig|fb|yt>-<job>`; `linkFor.instagram` replaces it there
  (Instagram captions cannot hold links: the bio's link is `?src=ap-ig-bio`). Admin → Autopost → Results counts the
  visits, sign-ups and payments per post.
- **Two a day**: `videosPerRun` (and `maxPostsPerDay`); the second video takes the other free hour.
- **Without the song**: each video also has a `-nomusic` copy (voice and end card kept), downloaded from Admin → Autopost
  → Videos to post from the Instagram app with a trending sound.
- **From people**: a Reel exported in the studio can be shared with Shubix with the person's yes ("Get featured").
  Approved in Admin → Autopost → From people, it gets "Made with Shubix by @name" and is posted on Instagram and
  Facebook only (never YouTube: the song is theirs).
