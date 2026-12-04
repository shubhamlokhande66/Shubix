---
name: video
description: Make today's Shubix marketing video (story, comedy, podcast, motion or series) from a script Claude writes and checks. Only when the owner types /video, with or without an idea, kind or language after it.
disable-model-invocation: true
---

# /video: one Shubix marketing video

The owner types `/video` (maybe with words after it: an idea, a kind, a language). Make ONE finished, SHORT video
and hand it over. Ask nothing unless the owner's words are unclear. Never post it: posting is the owner's.

## 1. Pick (different every day)

- Read the last 7 days' `plan.txt` in the videos folder (below): never the same kind, topic, hook or language two
  days running.
- Kinds: `story` (default: a story promo), `comedy` (3D), `podcast`, `motion`, `series`.
- Languages: `hindi` (default), `marathi`, `english`. Topics: travel, friends, food, gym, wedding, city night,
  beach, festival, dance, nature.

## 2. Write the script, then check it yourself

**55 to 75 words** of simple Hinglish in Roman letters (the maker speaks it in the chosen language), which comes
out at **25 to 32 seconds**. Longer is boring: cut, never pad.

The owner's rules (the content kit, https://claude.ai/artifact/7Sn1Lmr7K2kcJx7DL1bqNj):
- Every video sells the app with a POINT. A relatable, fictional Indian person, one specific problem, Shubix's
  REAL feature as the turn, a payoff the viewer feels, and one closing line that says the point, then
  "Free on shubix.in".
- Real features only: Beat Reel (clips + song, one tap, cuts on the beat, best moments first), Copy a Reel's style,
  Photo Reel, Vlog / Talking (silences cut, captions, AI dub), Smooth slow motion, Ask Shubix AI.
- Never: user counts, views, money, ratings, "no.1", other apps by name, real people.

Before making it, score the script out loud against this list. Rewrite until every line is a yes:
1. **Hook in the first line:** a contrast, a shock or a question that makes someone stop scrolling. "Raat ke 2
   baje" alone is not a hook. "Shaadi mein sab naach rahe the. Riya nahi." is.
2. **One clear problem** the viewer has had themself, with a stake (a deadline, a missed moment).
3. **The app comes by the middle**, as the turn, doing one real thing.
4. **The payoff answers the hook** (she wasn't dancing, now she is).
5. **The point in one closing line**, the reason to download, before "Free on shubix.in".
6. **No filler:** each line moves the story. 55 to 75 words.

## Reel kinds (before-after, reel, tip): no script, no scenes

- **What they show:** the real Shubix Reel made from clips. `before-after` = the raw clips (BEFORE) then the Reel (AFTER),
  13 to 20 s. Use them often: they prove the app works.
- **Clips:** qa's own clips (Admin → Autopost → Clips) first, then free stock when `PEXELS_API_KEY` or
  `PIXABAY_API_KEY` is set. Never the owner's personal videos.
- **Song:** qa's songs, royalty-free first.
- **Words:** write `$D/words.json` yourself, then pass `VIDEO_WORDS="$D/words.json"` and skip steps 2 and 3:
  `{"title", "hook": {"screen": "<max 6 words>", "say": "<Devanagari line>"}, "points": [], "caption", "hashtags"}`.
- **Run:** `VIDEO_KIND=before-after`. The studio runs in Chrome against qa's website:
  - laptop: `PLAYWRIGHT=<path to playwright-core>`, with the installed Chrome (`CHANNEL=chrome`);
  - cloud: `npx playwright install chromium` once, `CHANNEL=chromium`.
- **Timing:** about 10 to 20 minutes.

## 3. Design the scenes yourself (no OpenAI)

Write `$D/design.json` in the `StoryScript` shape (`shubix/BE/api/src/server/autopostStory.ts`; a finished example is
`script.json` in any earlier video folder):
- `say` = the spoken line in Devanagari for Hindi or Marathi; `caption` = the same line in simple English.
- One scene per line, 6 to 8 scenes. Each `visual` paints exactly what the line says: same people (their `look`
  in `characters`), the same `world`.
- The hook's picture is the hook's contrast. `move`, `grade` and caption place vary from scene to scene.
- Copy `look` from an earlier `script.json`, and set its `keywords` to the words to stress.
The maker checks the shape (zod) and stops with the field that is wrong. Fix it and run again.

## 4. Make it

```bash
D="<videos folder>/<YYYY-MM-DD>[-2]"   # laptop: C:/Users/acer/Desktop/Shubix videos/daily ; cloud: ~/videos
mkdir -p "$D"   # write script.txt and plan.txt (kind, lang, topic, hook, point: one line each)
cd shubix/BE/api && VIDEO_OUT="$D" VIDEO_DESIGN="$D/design.json" VIDEO_KIND=<kind> VIDEO_LANG=<lang> \
  NODE_OPTIONS=--max-old-space-size=1536 npx vitest run test/marketing/video-make.test.ts > "$D/log.txt" 2>&1
```

- Run it in the background. It takes 5 to 10 minutes; on the 4 GB laptop run nothing else heavy meanwhile.
- **Keys:** from the environment, else the laptop's `.env` files: `SARVAM_API_KEY` and `AUTOPOST_KEY` (qa's).
  `OPENAI_API_KEY` is needed only without `VIDEO_DESIGN`, when OpenAI designs the scenes from `VIDEO_SCRIPT`.
- **Pictures:** qa's `/api/autopost/picture`, sent as the owner's make, so it works while Autopost is Off.
- **Network drop** ("could not be reached"): run it again once.
- **First run in a cloud session:** `cd shubix && pnpm install`, and ffmpeg (`apt-get install -y ffmpeg` if
  `ffmpeg -version` fails); for Reel kinds also `npx playwright install --with-deps chromium`.
- **Script check:** the check is yours (step 2's list). OpenAI's scorer runs only on the `VIDEO_SCRIPT` road.

## 5. Check and hand over

- The video is `$D/<kind>-<lang>.mp4`; `done.txt` has its length and cost.
- Take 5 frames (`ffmpeg -ss <t> -i <mp4> -frames:v 1 -vf scale=270:-1`) and `hstack` them into `frames.jpg`. Look at
  them. Say honestly what is weak: length over 35 s, wrong captions, a picture that does not fit, the app not shown.
- Write `$D/post.txt`:
  - a post caption of 2 to 3 lines, then `Free on Shubix: https://shubix.in`;
  - hashtags: `#shubix #reels #videoediting #reelsindia #aivideo` + 2 to 3 topic tags;
  - a YouTube title under 60 characters.
- **Laptop:** tell the owner the folder path. **Cloud:** publish a private claude.ai artifact page holding the
  mp4, the frames and post.txt (publish_files: index.html with a `<video>` + the files), and give its link.
- Tell the owner: the story in one line, its point, the length and the cost.
