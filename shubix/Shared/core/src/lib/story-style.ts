/* Story Maker (the Story Maker canvas, approved 2026-12-14): its steps, words and rules, the same on the website
 * (components/story/StoryMaker.tsx) and the Android app. The server plans the scenes (BE studio/story.ts). */

export const STORY_STEP_NAMES = ["Your story", "Look and voice", "Making", "Edit and export"] as const;
/** a story's longest: 3000 letters; its sentences are grouped into at most 12 scenes (the server's MAX_SCENES) */
export const STORY_MAX_LETTERS = 3000, STORY_MAX_SCENES = 12;

export const STORY_START = {
  title: "Story Maker",
  h1: "Your story.", h1b: "Told as a Reel",
  checks: ["Write it or paste it: up to 12 scenes", "A picture for every scene, or animated text", "Narrated in AI voices, captions in", "Preview, make changes and export"],
  button: "Write your story",
  under: "Hindi, Marathi, English and more · one narration charge per story",
} as const;

/** the sentences of a story: the engine speaks and captions the same ones (engine.ts storySentences) */
export const sentencesOf = (t: string) => (t.replace(/\s+/g, " ").match(/[^.!?।]+[.!?।]*/g) || []).map((s) => s.trim()).filter((s) => s.length > 1);
/** how many scenes the sentences make (more than 12: two or more sentences share a scene, in order) */
export const scenesOf = (n: number) => (n <= STORY_MAX_SCENES ? n : Math.ceil(n / Math.ceil(n / STORY_MAX_SCENES)));

export const STORY_EXAMPLES: readonly (readonly [string, string])[] = [
  ["The thirsty crow", "On a hot summer day, a thirsty crow flew over the village looking for water. At last he found a pot with a little water at the bottom. His beak could not reach it. He dropped pebbles into the pot, one by one. The water rose higher and higher. He drank happily and flew away."],
  ["Krishna and the butter", "Little Krishna loved fresh butter more than anything. One morning, Yashoda went to the river and left the butter pot hanging high. Krishna and his friends made a tower and reached it. They ate the butter and laughed. Yashoda came back and saw the empty pot. Krishna smiled so sweetly that she laughed too."],
  ["Sunset in Goa", "The sun rises slowly over the calm sea in Goa. Fishermen push their colourful boats into the water. By noon, the beach is full of music and laughter. In the evening, the sky turns orange and pink. Friends sit on the sand and watch the sun go down. The day ends with the sound of the waves."],
];

export type StoryLook = "pictures" | "text";
export const STORY_LOOKS: Record<StoryLook, readonly [string, string]> = {
  pictures: ["Pictures", "A picture for every scene, the words as captions"],
  text: ["Text & shapes", "Animated words, labels and shapes"],
};
/** the picture styles (the server's ART_STYLES): the free ones are found pictures, the others are made by AI (credits,
 * on the plans with Shubix AI); the server lists only those this person can use */
export const STORY_STYLES: readonly { id: string; name: string; free: boolean }[] = [
  { id: "classical", name: "Classical painting", free: true }, { id: "photo", name: "Real photos", free: true },
  { id: "watercolor", name: "Storybook", free: false }, { id: "3d", name: "3D animated", free: false },
  { id: "cinematic", name: "Cinematic", free: false }, { id: "anime", name: "Anime", free: false }, { id: "comic", name: "Comic book", free: false },
];

export const STORY_OPTIONS = {
  style: ["Picture style", "Shubix finds or makes a picture for every scene"],
  narrator: ["Narrator", "The voice that tells the story"],
  captions: ["Captions", "The words of each scene as it is said"],
  clips: ["Your own clips or photos", "Instead of the pictures Shubix finds"],
  song: ["A song", "Plays softly under the narration"],
} as const;

/** the narrators: the Indian voices (Sarvam), and the others */
export interface StoryVoice { key: string; label: string; gender?: string; provider?: string }
export const voiceGroup = (v: StoryVoice): string => (v.provider === "sarvam" ? "Indian voices" : "Any language");
/** the groups there are, and the one shown: the one chosen, else the narrator's own */
export function voiceGroups(voices: readonly StoryVoice[] | null, chosen: string, voice?: StoryVoice) {
  const groups = [...new Set((voices ?? []).map(voiceGroup))];
  return { groups, shown: chosen && groups.includes(chosen) ? chosen : voice ? voiceGroup(voice) : groups[0] ?? "" };
}
/** no narrator yet: why */
export const noVoice = (signedIn: boolean, voices: readonly StoryVoice[] | null) => !signedIn ? "Sign in to choose a voice" : voices ? "No voices right now" : "Loading the voices…";
/** enough is written to go on */
export const storyReady = (text: string) => text.trim().length >= 10 && sentencesOf(text).length > 0;

/** Making: its steps (ids as the progress names them) */
export const STORY_MAKING_STEPS: Record<StoryLook, readonly (readonly [string, string])[]> = {
  pictures: [["pics", "Finding a picture for each scene"], ["voice", "Recording the narration"], ["build", "Building the scenes, captions in"], ["video", "Making your video"]],
  text: [["plan", "Designing a card for each scene"], ["voice", "Recording the narration"], ["cards", "Animating the cards"], ["video", "Making your video"]],
};
export const STORY_TIPS: readonly (readonly [string, string])[] = [
  ["One sentence, one scene.", "Short sentences make lively Reels."],
  ["Change a picture in a tap.", "In the editor, tap a scene and pick another."],
  ["Your story, your voice.", "Record yourself later in the editor's Voice tool."],
];

/** what it costs, said before Make: the narration once, an AI picture per scene (found pictures and cards cost nothing) */
export function storyCost(o: { scenes: number; voice: number; picture: number; aiStyle: boolean; ownClips: boolean; look: StoryLook }) {
  const pics = o.look === "pictures" && o.aiStyle && !o.ownClips ? o.scenes * o.picture : 0;
  return { total: o.voice + pics, voice: o.voice, pics };
}
export const storyCostLine = (c: { total: number; voice: number; pics: number }, scenes: number) =>
  c.total ? `About ${c.total} credits: narration ${c.voice}${c.pics ? ` + ${scenes} AI pictures ${c.pics}` : ""}. Never more than this.` : "";

export const STORY_POPUPS = {
  signIn: { title: "Sign in to make your story", body: "The narration is made by Shubix's AI voices, so a free account is needed. Your story stays as you wrote it.", ok: "Sign in", cancel: "Cancel" },
  locked: (name: string) => ({ title: `${name} is on Shubix AI plans`, body: `${name} pictures are made by AI for each scene. Classical painting and Real photos are on every plan.`, ok: "See plans", cancel: "Keep this style" }),
  credits: (need: number, have: number) => ({ title: `${need} credits needed`, body: `You have ${have}. Buy credits, or choose Text & shapes, a free picture style or a shorter story.`, ok: "Buy credits", cancel: "Change the story" }),
  tooLong: (n: number, scenes: number) => `${n} sentences: they are shown as ${scenes} scenes (some scenes have two or more sentences).`,
  failed: "Your story couldn't be made this time.",
} as const;
