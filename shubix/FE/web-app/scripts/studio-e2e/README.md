# The studio, start to end

The website's studio in a real browser, as a creator uses it: choose a song, add clips, Generate, play, Export. Then the
exported file itself is measured. It runs in Shubix CI (Actions → Shubix CI → Run workflow → what: `studio-e2e`), or by
hand against a running website:

```
node ../studio-beats/make-sets.mjs /tmp/beats            # songs whose beats are known
node make-media.mjs /tmp/media /tmp/beats                # 12 clips, each one colour of its own; clip 5 opens on 3 s of black
BASE=http://localhost:3001 MEDIA=/tmp/media OUT=/tmp/e2e CHANNEL=chrome node run.cjs
python3 analyze.py /tmp/media /tmp/e2e
```

`STOP_AFTER=made` stops each run once the Reel is made (no preview, no export: seconds instead of minutes); the edit is
kept as `<run>-made.json` (its shots, the song's cuts, the plan, the review) either way.

`run.cjs` needs Playwright (`PLAYWRIGHT=<path to playwright-core>`); `CHANNEL=chrome` uses the installed Chrome, which
has the H.264 encoder the export wants. `ONLY=A,C` runs some of the runs.

## The runs

| | |
|---|---|
| A | a computer, as it comes (clips In my order, 1080p): 12 clips, a steady 124 BPM song |
| B | a computer, Mix all clips for the whole song, 720p: 5 clips (one mostly black), bhangra |
| C | a phone-sized screen with touch, as it comes, 720p: 8 clips, a dembow song |
| D | a computer, a Talking Reel (a vlog, a tutorial), 720p: three clips of speech in English, Hindi and Marathi with known pauses (`../studio-talk/make_talk.py`, needs espeak-ng), no song |
| E | a computer, one clip of 4 s under a slow song (72 BPM), 720p: a slow motion Reel of about 8 s, no "add more clips" |
| F | a computer, the same clip under a fast song (124 BPM), 720p: a Reel about as long as the clip |
| G | a computer, one clip of 10 s, 720p: one take, as filmed up to the song's moment and in slow motion from there (the speed before and after is measured in the file) |
| H | a computer, five clips, then "clip slow kar" typed to Shubix: what it answers, each shot's speed before and after |
| K | a phone screen, 100 clips at once (80 × 1080p 30 fps, 15 × 1080p 60 fps, 5 × 4K): read, made, played, exported; the preview's own watch and the page's memory |
| M | a phone screen, the processor 4 times slower, the 60 fps clips' copies made by playing them, a 60 fps export: no picture skipped in the copies (each picture shown once) |

No API runs behind the website here: `/api/auth/me` is answered "accounts are off" so Generate goes on, the popup
"Shubix is not answering right now" is closed, and what needs an account or the cloud (Shubix AI's plan, saving to My
Reels, credits) is not part of this. The popups answered on the way are written in the report.

## What is measured

From the page (`report.json`): how long each step took and how long the page was blocked, the edit (its shots, clips,
the review's score), the preview's frame rate, the export's own check.

From the exported file (`analysis.json`):
- what the file is: size, frame rate, length, sound;
- which clip every frame shows (by its colour), so where the picture really cuts: against the cuts the edit planned and
  against the song's true beats, in ms (one frame is 33 ms; the studio cuts one frame before the beat on purpose);
- the clips really in the picture; black frames; whether the black part of clip 5 is shown;
- sound against picture: how far the song in the file is from where the edit put it.
- a Talking Reel: how much of the speech is in the Reel and how much of the long pauses (against the phrases really
  spoken), and shot by shot whether the voice in the file is the clip's own and how late it is against the picture.

The runner has no graphics card: the preview's frame rate and the export's time there say nothing about a phone.
Screenshots are written into the log too (small JPEGs between `SHOT` and `END`), for a run whose files cannot be fetched.

## The editing tools (`tools.cjs`)

The website's preview with real clips: a Reel made from a song and four clips, then keyframes (a 2.5x zoom at the end of
the longest shot) and a red square photo as a layer with each mask shape. Run on 2026-11-15 (the user's clips): the
keyframed frame changed (88 of 255 on average), and every shape kept the photo's middle and cut its box's corner
(`none` and `line` keep the corner, as they should: no mask, a straight wipe). No page errors. The same tools are run
on the Android engine with no page in `FE/mobile-app/tests/tools.test.ts`.
