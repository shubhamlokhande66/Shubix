/**
 * Sarvam's newer voices (bulbul:v4-flash, Rs 2 per 1000 letters), each made for one way of speaking: the ones the owner
 * listened to and chose for Shubix's videos because they sound like a person talking, not an AI reading (2026-12-02).
 * Their names have an underscore (the older bulbul:v3 voices do not), and that is how a line goes to this model.
 * [name, what it sounds like (for the AI that picks the voices), gender]
 */
export const SARVAM_V4_MODEL = "bulbul:v4-flash";
export const SARVAM_V4_VOICES: readonly [string, string, "male" | "female"][] = [
  ["sunny_hi_reels", "young guy made for Reels, casual 'bhai' energy, Hindi/Hinglish", "male"],
  ["rehan_hi_social", "young guy, social media, friendly and quick", "male"],
  ["aayan_hi_conversational", "young guy talking to a friend, relaxed", "male"],
  ["mohit_hi_conversational", "guy in his late 20s, natural and warm", "male"],
  ["tarun_hi_conversational", "guy, easy everyday talk", "male"],
  ["chirag_hi_social", "young guy, lively social media tone", "male"],
  ["vipul_hi_social", "guy, upbeat social media tone", "male"],
  ["shubh_hi_stories_dramatic", "deep dramatic storyteller (epics, history, Mahabharat)", "male"],
  ["anand_hi_documentary", "mature documentary narrator, calm and serious", "male"],
  ["mukul_hi_suspense", "suspense and mystery narrator", "male"],
  ["ashok_hi_character", "character voice for a cartoon or an older man", "male"],
  ["advait_hi_character", "character voice for a cartoon, playful", "male"],
  ["ritu_hi_reels", "young woman made for Reels, natural and bright", "female"],
  ["simran_hi_social_excited", "young woman, excited social media tone", "female"],
  ["shreya_hi_conversational", "young woman talking to a friend", "female"],
  ["suhani_hi_social", "young woman, friendly social media tone", "female"],
  ["ritu_hi_social_lively", "woman, lively and cheerful", "female"],
  ["nilesh_mr_conversation", "Marathi guy, natural everyday talk", "male"],
  ["mukul_mr_stories", "Marathi male storyteller", "male"],
  ["soham_mr_narration", "Marathi male narrator", "male"],
  ["rupali_mr_stories", "Marathi female storyteller", "female"],
  ["ishita_mr_conversational", "Marathi woman, natural talk", "female"],
];
export const V4_NAMES = SARVAM_V4_VOICES.map(([n]) => n) as [string, ...string[]];
export const isV4 = (name: string) => SARVAM_V4_VOICES.some(([n]) => n === name);
/** for the AI: the voices to choose from, one per line */
export const V4_FOR_AI = SARVAM_V4_VOICES.map(([n, d, g]) => `${n} (${g}: ${d})`).join("; ");
/** a voice of this gender not used yet (the narrator and each character always sound different) */
export function otherVoice(gender: string, used: string[], marathi = false) {
  const fits = SARVAM_V4_VOICES.filter(([n, , g]) => g === gender && !used.includes(n));
  return (fits.find(([n]) => n.includes(marathi ? "_mr_" : "_hi_")) ?? fits[0] ?? SARVAM_V4_VOICES[0])[0];
}
