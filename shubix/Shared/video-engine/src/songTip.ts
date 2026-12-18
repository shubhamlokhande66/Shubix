/** Exported "Without the song": where to add the song in Instagram so the cuts land on its beats. One copy for the
 * website's and the Android app's studio (editBrain noSongTip) and the app's Manual edit export, which wrote its own. */
export function noSongTipFor(a: { talk?: boolean; song?: string | null; start?: number; voiceover?: boolean }) {
  if (a.talk) return "your voice is in the video; add any song as Instagram's sound, quietly under it.";
  const nm = a.song ? a.song.replace(/\.[^.]+$/, "") : "the song", s = Math.max(0, Math.round(a.start ?? 0));   // rounded as the song card says it (beat-sync clock): "from 0:24", not 0:23
  return `in Instagram tap "Add audio", choose "${nm}" and start it at ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}${a.voiceover ? " (your voiceover is in the video)" : ""} — the cuts land on its beats.`;
}
