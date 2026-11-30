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
| `IG_USER_ID`, `IG_TOKEN` | the Instagram professional account's id and a token with `instagram_business_basic`, `instagram_business_content_publish` |
| `FB_PAGE_ID`, `FB_PAGE_TOKEN` | the Page and a Page token with `pages_manage_posts`, `pages_read_engagement`, `read_insights` |
| `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN` | a Google OAuth client and a refresh token with `youtube.upload` (and `youtube.readonly` for the numbers) |

A platform without its secrets is skipped.

## Commands (run in the brand's folder, or set `AUTOPOST_DIR`)

```
node src/run.mjs plan                      # the next video's plan, from what worked
node src/run.mjs ready <job> <https-url> <seconds> <title> [caption-file]
node src/run.mjs approve <job>
node src/run.mjs publish                   # approved videos whose hour has come
node src/run.mjs collect                   # numbers a day and a week after posting, and the scores
node src/run.mjs report                    # what was learned, in words
```

The video must be at a public `https` address: Instagram and Facebook fetch it from there.

## How it learns

Every post is scored by its numbers after one day against the platform's usual (its median), with shares, saves and
comments counted heavier. Each choice in `brand.json` (`kind`, `hook`, `length`, `hour`, any you add) keeps the
scores of the videos that used it. The next plan takes the best option of each choice, carefully (few videos pull a
score toward the usual), and `explore` of the time the least tried one, so a good idea never tried is still found.

## Another brand

Copy `brands/shubix` to `brands/<name>`, change `brand.json` (hours, hashtags, link, choices), give it its own
secrets, and its own maker. Nothing in `src/` changes.

`npm test` runs the tests (Node's own runner, no install).
