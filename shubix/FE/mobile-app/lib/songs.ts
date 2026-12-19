import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { createAudioPlayer } from "expo-audio";
import { keepFile } from "./projects";
import { RECENT_SONGS_MAX } from "@mobile/core/lib/beat-sync";

/** A song for the Create flow (the website's Choose song and Recent songs): a file from the phone, kept in the app's
 * own folder so it is still there next time, with its length in seconds once read. */
export type Song = { uri: string; name: string; duration: number };
const KEY = "shubix.recentSongs";

export async function recentSongs(): Promise<Song[]> {
  let all: Song[] = [];
  try { all = JSON.parse((await AsyncStorage.getItem(KEY)) || "[]") as Song[]; } catch { return []; }
  // (a list saved before the rule in remember: its repeats shown once, the newest)
  return all.filter((s, i) => !all.slice(0, i).some((o) => o.name === s.name && Math.abs((o.duration || 0) - (s.duration || 0)) < 0.5));
}
async function remember(song: Song) {
  // (a dropped song's file stays: a draft waiting on the create page may still use it)
  // the same song picked again is a new copy (a new path each time): the same name and length is the same song, kept once
  // (2026-12-19: beat_120 twice in Recent songs)
  const same = (s: Song) => s.uri === song.uri || (s.name === song.name && Math.abs((s.duration || 0) - (song.duration || 0)) < 0.5);
  const list = [song, ...(await recentSongs()).filter((s) => !same(s))].slice(0, RECENT_SONGS_MAX);
  await AsyncStorage.setItem(KEY, JSON.stringify(list));
}
export async function forgetSong(uri: string) {
  await AsyncStorage.setItem(KEY, JSON.stringify((await recentSongs()).filter((s) => s.uri !== uri)));
  try { new File(uri).delete(); } catch { /* already gone */ }
}

/** How long a song is: read by the phone's player (0 when it cannot be read within a few seconds). */
export function songLength(uri: string): Promise<number> {
  return new Promise((resolve) => {
    const player = createAudioPlayer(uri);
    const done = (d: number) => { clearInterval(poll); clearTimeout(stop); player.remove(); resolve(d); };
    const poll = setInterval(() => { if (player.isLoaded && player.duration > 0) done(player.duration); }, 120);
    const stop = setTimeout(() => done(0), 6000);
  });
}

/** The phone's file picker (songs, or a video's sound): null when nothing was chosen. `kind`: a song or a video. */
/** Match a Reel's Style: the Reel to match, from the phone's videos (gallery) or its files; kept like a song (its sound
 * is the Reel's song), never added to the recent songs */
export async function pickRefVideo(from: "gallery" | "files"): Promise<Song | null> {
  if (from === "files") return pickSong("video");
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], allowsMultipleSelection: false, quality: 1 });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0], name = (a.fileName || `Reel-${Date.now()}.mp4`), uri = await keepFile(a.uri, "songs", `${Date.now()}-${name}`);
  return { uri, name: name.replace(/\.[^.]+$/, ""), duration: a.duration ? a.duration / 1000 : await songLength(uri) };
}
export async function pickSong(kind: "audio" | "video" = "audio"): Promise<Song | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: kind === "video" ? ["video/*"] : ["audio/*", "video/*"], copyToCacheDirectory: true });
  if (r.canceled || !r.assets[0]) return null;
  const file = r.assets[0], uri = await keepFile(file.uri, "songs", `${Date.now()}-${file.name}`);
  const song = { uri, name: file.name.replace(/\.[^.]+$/, ""), duration: await songLength(uri) };
  if (kind === "audio") await remember(song);
  return song;
}
