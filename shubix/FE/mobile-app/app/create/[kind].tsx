import { markShown } from "../../lib/wholeShown";
import { usePathname as usePathNow } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Keyboard, Modal, Platform, Pressable, View, useWindowDimensions } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useNetworkState } from "expo-network";
import { reallyOffline } from "../../lib/net";
import { makeButton, makeLine, type MakeHow } from "@mobile/core/lib/beat-sync";
import { agoWords, creditNote, lowCredits, lowCreditsNext, makingHow, makingNote, makingSteps, resumeAsk, stopAsk } from "@mobile/core/lib/make-flow";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useApi, useStudioText } from "@mobile/hooks";
import { FlowGlows } from "../../components/organisms/home/Motion";
import { Beats } from "../../components/organisms/home/HomeStory";
import { Button, Gold, MakingScreen, askAction, chooseAction, confirmAction, tasks, tell, useColors, useTheme, useKeyboardHeight, KeyboardScroll, LoaderIcon } from "@mobile/ui-mobile";
import { MATCH_NOTE, MATCH_POPUPS, MATCH_START } from "@mobile/core/lib/match-style";
import { TALK_MANY_MIN, TALK_ONE_MAX, TALK_START, type CapLine, type TalkDone } from "@mobile/core/lib/talk-style";
import { CAP_LANG_NAMES, TalkHearing, TalkReel, TalkStart } from "../../components/organisms/TalkStyle";
import { MatchReading, MatchStart, RefBar, ShotsStrip, StyleFound, useRefProgress, type RefInfo } from "../../components/organisms/MatchStyle";
import { clock } from "@mobile/utils";
import { PlanGate } from "../../components/templates/PlanGate";
import { ManualEdit } from "../../components/organisms/ManualEdit";
import type { ProjectClip } from "@mobile/validations";
import { cutMoment, engine, engineOn, keepAwake, onClipRead, shotsOf, watchRef, type Moment, type SongAnalysis } from "../../lib/engine";
import { errorMessage } from "@mobile/api-client";
import { mediaKindOf, pickTakes, shortReelFor, SHORT_REEL, type MediaPick, type ShortReel } from "@mobile/video-engine";
import { forgetKeptFiles, keepPickedAssets, keepPickedFile, removeProject, saveProject, takeNewReelSeed } from "../../lib/projects";
import { askNotify, notifyAway } from "../../lib/notify";
import { pickRefVideo, pickSong, recentSongs, songLength, type Song } from "../../lib/songs";
import { fetchWithToken } from "../../lib/device";
import { mobileApi } from "../../lib/api";
import { AskShubix, styleFromWords } from "../../components/organisms/AskShubix";
import { pickInOrder } from "../../components/organisms/Gallery";
import { introSeen, markIntroSeen } from "../../lib/introSeen";
import { FlowAdjust, FlowChoose, FlowClips, FlowHead, FlowIntro, KINDS, ORDER, type ClipSettings, type ClipState, type FlowKind, type FlowStep } from "../../components/organisms/CreateFlow";

/** Create (/create/music, /talking, /photo, /copy): the song and the clips are chosen without waiting: each is read behind
 * the screen, one job after another, and shows how it goes on its own card. Make Reel opens the one popup, with the steps
 * done so far, then Shubix AI; then the editor opens. What was chosen stays as a draft until the Reel is made. */
/** a new kind (Beat Reel → Vlog from the menu: the same screen, another kind) starts at its own first step, never with
 * the other kind's step, song and clips */
export default function CreateScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  return <KindFlow key={kind} />;
}

function KindFlow() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  if (kind === "manual") return <ManualEdit />;   // Manual edit (the + sheet): the clips whole on the timeline
  // Copy a Reel and Story Maker open on their plan (the website's /create/copy, /create/story)
  return <PlanGate href={`/create/${kind}`}><CreateFlowScreen /></PlanGate>;
}
function CreateFlowScreen() {
  const pathNow = usePathNow();   // (this page has drawn: the app's bars go, see wholeShown)
  const params = useLocalSearchParams<{ kind: string; templateId?: string; ref?: string; song?: string }>();
  // Vlog / Talking video and its old link (the website's one entry for talking videos) are the app's Talking Reel
  const asked = params.kind === "vlog" || params.kind === "clips" ? "talking" : params.kind;
  const kind: FlowKind = (["music", "talking", "photo", "copy"] as const).find((k) => k === asked) ?? "music";
  const talking = kind === "talking";   // (made by the engine as the website: talk.ts)
  const words = useStudioText(), look = useColors(), insets = useSafeAreaInsets(), winH = useWindowDimensions().height, winW = useWindowDimensions().width, kb = useKeyboardHeight(), lightLook = useTheme().theme === "light", queryClient = useQueryClient(), order = ORDER[kind];
  // the right first step at once (the intro the first time only; Vlog and Match a Reel: their start every time)
  // Make pressed: the Making page until the Reel is ready (the website's BeatSync: Making from Make on, a page, no popup)
  const [makingOn, setMakingOn] = useState(false);
  const [step, setStep] = useState<FlowStep>(() => (kind !== "talking" && kind !== "copy" && introSeen() ? (ORDER[kind as FlowKind] ?? ORDER.music)[1] : "intro"));
  // Make Reel needs an account (free or paid), as on the website: signed out, the sign-in opens over this screen, which
  // stays as it is; signed in (and the email's code entered), back here the Reel is made without pressing again
  const { me } = useApi(), signedIn = !!me?.user && me.user.emailVerified !== false, signInFirst = useRef(false), makeNow = useRef<() => Promise<void>>(async () => {});
  useFocusEffect(useCallback(() => { if (signInFirst.current && signedIn) { signInFirst.current = false; void makeNow.current(); } }, [signedIn]));
  const [music, setMusic] = useState<SongAnalysis | null>(null), [song, setSong] = useState<Song | null>(null), [recent, setRecent] = useState<Song[]>([]), [reading, setReading] = useState(false);
  const [length, setLength] = useState(0), [start, setStart] = useState(0), [pick, setPick] = useState<MediaPick>(kind === "photo" ? "photos" : "videos"), [media, setMedia] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [chat, setChat] = useState(false);
  const [fromVideo, setFromVideo] = useState(false);
  // How to make it (board BS-Phone 2): Shubix AI or the Free edit; what Shubix AI costs and the balance
  const [how, setHow] = useState<MakeHow>("ai");
  // the internet goes while choosing the song or the clips: a message, by itself (boards BS-Phone 1-2 "No internet")
  const net = useNetworkState(), online = useRef(true);
  useEffect(() => {
    // Android says "not reachable" for a moment on coming back from the gallery or a picker (owner 2026-12-15: the popup
    // came while online): only a phone off the internet for 3 s says so
    const on = net.isConnected !== false && net.isInternetReachable !== false;
    if (on) { online.current = true; return; }
    if (!online.current) return;
    const t = setTimeout(() => void reallyOffline().then((off) => { if (!off) return; online.current = false; if (step === "choose" || step === "adjust" || step === "clips")
      tell(words(step === "clips" ? "No internet. Your clips are read on this device, so nothing stops. Shubix AI needs the internet to make the Reel." : reading ? "No internet. Taking the song from the video goes on: it happens on this device." : "No internet. Shubix AI needs the internet to make the Reel; you can still add your song and clips."), "info");
    }), 3000);
    return () => clearTimeout(t);
  }, [net.isConnected, net.isInternetReachable]); // eslint-disable-line react-hooks/exhaustive-deps   // the song is taken from a video (board BS-Phone 1: its own words)
  const photos = pick === "photos", choosing = kind !== "talking" && kind !== "copy";   // the clips step's choice: Videos, Photos or Mix
  const [settings, setSettings] = useState<ClipSettings>({ order: "order", aspect: "1:1", pace: "natural", under: "0.09", fit: true });
  const [wish, setWish] = useState(""), [working, setWorking] = useState(false), [focused, setFocused] = useState(true);
  const [clipState, setClipState] = useState<Record<string, ClipState>>({}), [clipBest, setClipBest] = useState<Record<string, number>>({});
  const clipBad = useRef(clipState); clipBad.current = clipState;
  // the song and the clips are read one after another behind the screen (one heavy job at a time on a phone)
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const later = <T,>(job: () => Promise<T>) => {
    keepAwake(true, words("Shubix is reading your song and clips"));   // also with the screen off, or in another app
    const run = queue.current.then(job, job); queue.current = run.catch(() => undefined).finally(() => keepAwake(false)); return run;
  };
  // what a job finishing behind the screen has changed, for Make Reel, which waited for it
  const now = useRef({ music, start, length }); now.current = { music, start, length };
  const [price, setPrice] = useState<{ on: boolean; cost: number; balance: number | null } | null>(null);
  const keptBy = useRef(new Map<string, { clip: ProjectClip; name: string }>()), copied = useRef(0), lengthLater = useRef(0), badTold = useRef(0), seenBad = useRef(0), longOk = useRef("");
  const lengthChosen = useRef(false), onScreen = useRef(true), DRAFT = `create-draft-${kind}`;
  useEffect(() => { void recentSongs().then(setRecent); }, []);
  // Opening text (Auto / None): the creator's choice is kept for their next Reels
  useEffect(() => { void AsyncStorage.getItem("shubix.openText").then((t) => { if (t === "none" || t === "auto") setSettings((o) => ({ ...o, text: t })); }).catch(() => undefined); }, []);
  useEffect(() => { if (settings.text) void AsyncStorage.setItem("shubix.openText", settings.text).catch(() => undefined); }, [settings.text]);

  const go = (to: FlowStep | undefined) => to && setStep(to);
  const styleNow = () => styleFromWords(wish);
  // leaving the screen: the studio drops everything (no AI keeps working), so what it held is read again
  const making = useRef(false), stage = useRef<"song" | "clips" | "ai">("song"), askAgain = useRef(false), songStopped = useRef(false), madeReel = useRef<{ id: string; sig: string; media: ImagePicker.ImagePickerAsset[]; song: Song | null; start: number; length: number; kept: { uris: string[]; clips: ProjectClip[] } } | null>(null), kept = useRef<{ uris: string[]; clips: ProjectClip[] }>({ uris: [], clips: [] }), fresh = useRef(false), heard = useRef("");
  const longTold = useRef("");
  const spent = useRef(false);   // Shubix AI has started on this Reel: its credits are used   // the clips a long reading was told for
  const read = useRef<{ key: string; clips: ProjectClip[]; sources: ProjectClip[]; names: string[] } | null>(null), draft = useRef(`draft-${Date.now()}`);
  // the Stop making? question while it is open: a Reel that gets ready meanwhile waits for the answer (it opened over the
  // question, and Stop then did nothing: QA 2026-12-18)
  const stopOpen = useRef<Promise<unknown> | null>(null), stopped = useRef(false);
  const stop = () => { making.current = false; tasks.clear("flow"); read.current = null; heard.current = ""; fresh.current = true; engine.stop(); };
  // Cancel on the Making page: the studio stops what is running, what is done stays done, and Next goes on from there
  const cancelWork = () => {
    making.current = false; tasks.clear("flow"); tasks.clear("finish"); void engine.cancel().catch(() => undefined); setReading(false);
    if (stage.current === "song") songStopped.current = true;
    if (stage.current === "clips") askAgain.current = true;
    if (stage.current === "ai") setStep("clips");
  };
  // Cancel while making asks first (board Phone-4): before Shubix AI starts nothing is lost; after, the credits are
  async function askStop() {
    const lost = spent.current ? price?.cost ?? 0 : 0;
    // the question from the shared flow (Shared/core make-flow.ts stopAsk), as the website's Making screen asks it
    const a = stopAsk({ lost, how: makingHow(how, !!price?.on), talk: talking });
    const q = askAction({ title: words(a.title.t, a.title.v), body: words(a.body.t, a.body.v), ok: words(a.ok.t, a.ok.v), cancel: words(a.cancel.t), ...(a.danger ? { danger: true } : { keep: true }) });
    stopOpen.current = q; const v = await q.finally(() => { if (stopOpen.current === q) stopOpen.current = null; });
    // as the website (BeatSync stop): ok = stop; credits lost: a red Stop; none: Keep making is the gold one
    if (v === 0) { stopped.current = true; spent.current = false; cancelWork(); setMakingOn(false); }
  }
  // Discard Reel: nothing of it stays, back to Home
  async function cancelReel() {
    if (!(await confirmAction({ title: words("Discard this Reel?"), body: words("Your song, clips and progress for this Reel will be removed."), ok: words("Discard Reel"), cancel: words("Keep working"), danger: true }))) return;
    stop(); forgetKeptFiles(draft.current); void AsyncStorage.removeItem(DRAFT); router.replace("/");
  }
  useFocusEffect(useCallback(() => {
    setFocused(true); onScreen.current = true;
    return () => { setFocused(false); onScreen.current = false; if (making.current) stop(); };
  }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => {
    if (kind === "copy" && refView) { setRefView(null); if (refView === "read" || !media.length) go("intro"); return; }
    if (kind === "copy" && step === "clips" && refInfo) return setRefView("style");
    if (step === "adjust") return go("clips"); const i = order.indexOf(step); if (i <= 0) router.back(); else go(order[i - 1]);
  };
  useEffect(() => { if (Platform.OS === "web") return; const h = BackHandler.addEventListener("hardwareBackPress", () => { if (makingOn) void askStop(); else back(); return true; }); return () => h.remove(); }); // Android back: the screen before (Making: Stop making? first)
  // Next while its work was cancelled: the work again, or not; true on Proceed
  const notDone = async (body: string) => {
    const v = await askAction({ title: words("Analysis not done"), body, ok: words("Continue"), cancel: words("Not now"), extra: words("Discard Reel") });
    if (v === 2) void cancelReel();
    return v === 0;
  };

  // a song chosen: on to the clips at once, the song is read behind the screen
  // Copy a Reel: the Reel picked (its sound is the song) is read too, as the website reads it (its cuts, transitions, look)
  const refUri = useRef("");
  // Match a Reel's Style (the new design, 2026-12-14): the Reel is read on its own screen, then its style is shown
  // before the clips; Back on the clips shows it again
  const [refInfo, setRefInfo] = useState<RefInfo | null>(null), [refView, setRefView] = useState<"read" | "style" | null>(null), [refBad, setRefBad] = useState(false);
  const watch = useCallback((cb: Parameters<typeof watchRef>[0]) => (kind === "copy" ? watchRef(cb) : () => undefined), [kind]);
  const refProg = useRefProgress(watch);
  async function readRef(s: Song) {
    if (kind !== "copy" || refUri.current !== s.uri) return;
    try { const r = await engine.ref(s.uri, s.name); if (refUri.current === s.uri) setRefInfo({ ...r, name: s.name, uri: s.uri }); }
    catch (e) { if (refUri.current === s.uri && !/stopped/i.test(errorMessage(e))) setRefBad(true); else if (making.current) tell(errorMessage(e), "danger"); }
  }
  // its texts are read by Shubix AI after it (and the switch may change): read again while its screens are on
  useEffect(() => {
    if (kind !== "copy" || !refInfo) return;
    const t = setInterval(() => { void engine.refNow().then((n) => setRefInfo((o) => (o && JSON.stringify({ ...o, ...n }) !== JSON.stringify(o) ? { ...o, ...n } : o))).catch(() => undefined); }, 1200);
    return () => clearInterval(t);
  }, [kind, !!refInfo]); // eslint-disable-line react-hooks/exhaustive-deps
  // read: its style next, once its texts are read too
  useEffect(() => { if (refView === "read" && refInfo && !refProg.reading && !refInfo.textsBusy) setRefView("style"); }, [refView, refInfo, refProg.reading]);
  const pickRef = async () => {
    const v = await chooseAction({ title: words(MATCH_START.button), body: words("A Reel you saved or a screen recording works best."), cancel: words("Not now"), actions: [{ label: words("From my videos"), icon: "video" }, { label: words("From Files"), icon: "copy" }] });
    if (v !== 0 && v !== 1) return;
    let s: Song | null = null;
    try { s = await pickRefVideo(v === 0 ? "gallery" : "files"); } catch (e) { tell(errorMessage(e), "danger"); }
    if (!s) return;
    refUri.current = s.uri; setRefInfo(null); setRefBad(false); setRefView("read");
    const got = s; void choose(async () => got);
  };
  // it could not be read (board MR-Phone-2)
  useEffect(() => {
    if (!refBad) return;
    void askAction({ title: words(MATCH_POPUPS.unreadable.title), body: words(MATCH_POPUPS.unreadable.body), ok: words(MATCH_POPUPS.unreadable.ok), cancel: words(MATCH_POPUPS.unreadable.cancel) })
      .then((v) => { setRefBad(false); if (v === 0) void pickRef(); else { setRefView(null); go("intro"); } });
  }, [refBad]); // eslint-disable-line react-hooks/exhaustive-deps
  // Next: your clips; a Reel of one long shot asks first
  const styleNext = async () => {
    if (refInfo && refInfo.shots <= 1) {
      const v = await chooseAction({ title: words(MATCH_POPUPS.oneShot.title), body: words(MATCH_POPUPS.oneShot.body), cancel: words(MATCH_POPUPS.oneShot.cancel), actions: [{ label: words(MATCH_POPUPS.oneShot.ok) }, { label: words(MATCH_POPUPS.oneShot.other) }] });
      if (v === 1) { router.replace("/create/music"); return; }
      if (v !== 0) { void pickRef(); return; }
    }
    setRefView(null); go("clips");
  };
  const ownSong = kind === "copy" && song && song.uri !== refUri.current ? song.name : "";
  const hearLater = (s: Song) => { const i = order.indexOf("choose"); go(order[i + 1]); void later(() => hear(s)); };
  async function choose(pick: () => Promise<Song | null>) {
    setReading(true);
    try { const s = await pick(); if (s) { setSong(s); hearLater(s); setRecent(await recentSongs()); } } catch (e) { tell(errorMessage(e), "danger"); } finally { setReading(false); }
  }
  // from Explore (the website's ?ref= / ?song=): "Remix with my clips" opens Copy a Reel with that Reel; a trending song
  // or the challenge's song opens a Beat Reel with it
  const fromLink = useRef(false);
  useEffect(() => {
    if (fromLink.current) return;
    const ref = params.ref ?? "", sid = params.song ?? "";
    if (kind === "copy" && /^\/api\/explore\/[0-9a-f]{24}\/file$/.test(ref)) {
      fromLink.current = true;
      void choose(async () => { const uri = await fetchWithToken(mobileApi.absoluteAsset(ref), `explore-${ref.split("/")[3]}.mp4`); refUri.current = uri; return { uri, name: words("Reel from Explore"), duration: await songLength(uri) }; });
    } else if (kind !== "copy" && kind !== "talking" && /^[0-9a-f]{24}$/.test(sid)) {
      fromLink.current = true;
      void choose(async () => { const uri = await fetchWithToken(mobileApi.absoluteAsset(`/api/songs/${sid}/file`), `song-${sid}.mp3`); return { uri, name: words("Song"), duration: await songLength(uri) }; });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, from the link
  }, [kind]);
  async function pickRecent(s: Song) {
    setSong(s.duration ? s : { ...s, duration: await songLength(s.uri) }); hearLater(s);
  }
  // once for this Reel, at its first use of the studio (not on opening this screen: leaving without making a Reel keeps
  // the last Reel's session; a second song for this same Reel does not start it again)
  // (and the Making steps of the last Reel go with it: its ticks showed on this one, Shubix AI done before it began)
  const startFresh = () => { if (!fresh.current) { fresh.current = true; engine.fresh(); tasks.fresh(); } };
  // the song as the website's engine hears it (its beats, drops and breaks, checked by Shubix: the Reel is cut on them); the popup shows the way
  async function hear(s: Song) {
    setMusic(null); setStart(0); songStopped.current = false;
    if (!engineOn) { tell(words("The song's beats and the Reel's edit are made by the Shubix app: Expo Go cannot run them."), "info"); return false; }
    startFresh(); tasks.clear("ai"); stage.current = "song"; making.current = true; tasks.start("flow", "music", words("Adding your song"), s.name);   // (another song: Shubix AI's step is to come again)
    try {
      const m = await engine.song(s.uri, s.name);
      // a song under 10 s (board Phone-1): too short to cut a Beat Reel on
      if (!talking && m.duration > 0 && m.duration < 10) {
        making.current = false; tasks.clear("flow");
        // the Reel to match is the short one, not a song (2026-12-19: it said "This song is too short ... A Beat Reel needs a song")
        if (kind === "copy" && refUri.current === s.uri) { void refShort(m.duration); return false; }
        void songAgain("short", m.duration); return false;
      }
      setMusic(m); heard.current = s.uri;
      await readRef(s);
      // the Reel's length until the person chooses one: 30 s on the song's best part, a short song whole
      if (!lengthChosen.current && m.duration > 45) { setLength(30); setStart((await engine.choose({ length: 30 })).start); }
      return true;
    }
    catch {
      // Match a Reel whose Reel has no song we can read: its style is read all the same, and a song is asked for on its screen
      if (kind === "copy" && refUri.current === s.uri) { making.current = false; tasks.clear("flow"); setSong(null); await readRef(s); return false; }
      if (making.current) { making.current = false; tasks.clear("flow"); void songAgain(/\.(mov|mp4|m4v|webm|3gp)$/i.test(s.uri) || /\.(mov|mp4|m4v|webm|3gp)$/i.test(s.name) ? "video" : "unread"); } return false; }
    finally { making.current = false; tasks.clear("flow"); }
  }
  // the Reel to match is under 10 s: say so, and pick another Reel (or back to the start)
  async function refShort(secs: number) {
    const o = MATCH_POPUPS.short;
    setSong(null); setMusic(null); heard.current = "";
    const v = await askAction({ title: words(o.title), body: words(o.body, { n: String(Math.max(1, Math.round(secs))) }), ok: words(o.ok), cancel: words(o.cancel) });
    if (v === 0) void pickRef(); else { setRefView(null); go("intro"); }
  }
  // the song could not be used (board Phone-1): a popup, and the way to pick another
  async function songAgain(why: "short" | "video" | "unread", secs = 0) {
    const o = why === "short"
      ? { title: words("This song is too short"), body: words("It is {n} s long. A Beat Reel needs a song of at least 10 s.", { n: Math.max(1, Math.round(secs)) }), ok: words("Choose another song") }
      : why === "video" ? { title: words("This video has no sound"), body: words("Pick a video with music in it, or add a song file."), ok: words("Choose another video") }
      : { title: words("We couldn't read this song"), body: words("The file may be broken or not a song. Try another MP3, M4A or WAV file."), ok: words("Choose another song") };
    setSong(null); setMusic(null); heard.current = "";
    if (order.includes("choose")) go("choose");
    await askAction({ ...o, cancel: words("Close") });
  }
  // the Reel's length: the website's engine places the part on the song's best part (without it, from the start)
  async function lengthTo(n: number) {
    lengthChosen.current = true; setLength(n);
    if (!engineOn || !music) return setStart((t) => (n ? Math.max(0, Math.min(t, (music?.duration ?? song?.duration ?? n) - n)) : 0));
    try { setStart((await engine.choose({ length: n })).start); } catch (e) { tell(errorMessage(e), "danger"); }
  }
  // the part dragged on the waves
  async function partFrom(t: number) {
    lengthChosen.current = true; setStart(t);
    if (engineOn && music) try { setStart((await engine.part(t)).start); } catch (e) { tell(errorMessage(e), "danger"); }
  }
  const keyOf = (list: ImagePicker.ImagePickerAsset[]) => list.map((m) => m.uri).join("|");
  // the clips kept on the phone and read by the website's engine (compressed when heavy, each one analysed), in the popup
  async function readClips(list: ImagePicker.ImagePickerAsset[], sg: Song | null = song) {
    stage.current = "clips"; making.current = true; setWorking(true);
    tasks.start("flow", "clips", words("Adding your clips"), `${words("Clip")} 1 / ${list.length}`);
    // a lot of footage (long or many clips): said once, nothing held back. Every second is read, so the Reel stays as
    // accurate; it only takes longer (about a quarter of the footage's length on a mid-range phone)
    const footage = list.reduce((t, m) => t + (m.type === "video" ? (m.duration ?? 0) / 1000 : 0), 0);
    if (footage > 300 && longTold.current !== keyOf(list)) { longTold.current = keyOf(list); tell(words("{m} min of video: reading it takes about {n} min. Keep Shubix open.", { m: Math.round(footage / 60), n: Math.max(1, Math.round(footage / 240)) })); }
    // each clip's card says how it goes (its number in the name it is read by)
    setClipState((was) => Object.fromEntries(list.map((m) => [m.uri, was[m.uri] === "ok" ? "ok" : "wait"])));
    onClipRead((name, ok, best) => { const m = list.find((x) => keptBy.current.get(x.uri)?.name === name); if (!m) return; setClipState((was) => ({ ...was, [m.uri]: ok ? "ok" : "bad" })); if (ok && best != null) setClipBest((was) => ({ ...was, [m.uri]: best })); });
    try {
      // only the new ones are copied and read: what is kept stays, also when a clip is taken out or moved
      const rest = list.filter((m) => !keptBy.current.has(m.uri)), from = copied.current;
      const got = await keepPickedAssets(draft.current, rest, (n) => tasks.update("flow", (list.length - rest.length + n) / list.length, `${words("Clip")} ${Math.min(list.length, list.length - rest.length + n + 1)} / ${list.length}`), from);
      copied.current += rest.length;
      rest.forEach((m, i) => keptBy.current.set(m.uri, { clip: got[i], name: `${from + i + 1}-${got[i].name}` }));
      const clips = list.map((m) => keptBy.current.get(m.uri)!.clip);
      kept.current = { uris: list.map((m) => m.uri), clips };
      let sources = clips, names: string[] = [];
      if (engineOn && (sg || talking)) {   // (a Talking Reel may have no song: its clips are read all the same)
        startFresh();
        if (sg && songStopped.current) { setMusic(await engine.songAgain()); songStopped.current = false; heard.current = sg.uri; }
        if (sg && heard.current !== sg.uri) { // the studio started again (the screen was left): it has lost the song and its part
          tasks.update("flow", null, words("Reading your song…"));
          setMusic(await engine.song(sg.uri, sg.name)); heard.current = sg.uri;
          await readRef(sg);
          if (length) await engine.choose({ length });
          if (start) await engine.part(start);
        }
        await engine.choose({ order: settings.order, fit: settings.fit !== false, text: settings.text ?? "none", aspect: settings.aspect, mode: styleNow() || "auto", template: params.templateId ?? "" });
        // each clip numbered once (phones name many clips the same): the ones the studio kept, in its order
        names = (await engine.clips(list.map((m) => { const k = keptBy.current.get(m.uri)!; return { uri: k.clip.uri, name: k.name }; }))).names;
        if (!making.current) return false;
        // heavy clips (4K / HDR / 60 fps / a changing frame rate): the studio's smooth copies play instead (the phone's
        // preview and export decode them easily; the Reel is the same)
        const copies = new Map((await engine.copies()).map((c) => [c.name, c]));
        const byName = new Map([...keptBy.current.values()].map((k) => [k.name, k.clip]));
        sources = names.map((n) => { const c = byName.get(n), copy = copies.get(n); return c && copy ? { ...c, uri: `file://${copy.path}`, ...(copy.photo ? { kind: "video" as const, duration: copy.photo, sourceDuration: copy.photo, end: copy.photo } : {}) } : c; }).filter((c): c is ProjectClip => !!c);
      }
      if (!making.current) return false;
      read.current = { key: keyOf(list), clips, sources, names }; askAgain.current = false;
      return true;
    } catch (e) { if (making.current) tell(errorMessage(e), "danger"); return false; }
    finally {
      making.current = false; setWorking(false); tasks.clear("flow"); onClipRead(null);
      setClipState((was) => Object.fromEntries(Object.entries(was).filter(([, v]) => v !== "wait")));   // stopped: no card keeps spinning
    }
  }
  // Keep old Reel: the clips and song it was made from again, and the editor with it
  async function keepOldReel(old: NonNullable<typeof madeReel.current>) {
    setMedia(old.media); setSong(old.song); setLength(old.length); draft.current = old.id; kept.current = old.kept; keptBy.current = new Map(old.media.map((m, i) => [m.uri, { clip: old.kept.clips[i], name: `${i + 1}-${old.kept.clips[i]?.name}` }])); copied.current = old.media.length;
    if (old.song && heard.current !== old.song.uri) await hear(old.song);
    setStart(old.start);
    if (await readClips(old.media, old.song)) { await engine.keptOldReel().catch(() => undefined); setStep("clips"); router.push({ pathname: "/editor", params: { id: old.id } }); }
  }
  async function addMedia(fresh0 = false) {   // (fresh0: in place of the clips there: Another video)
    // the clips step's three choices take only what they say: Videos videos, Photos photos, Mix both (each photo a shot);
    // a talking Reel and Copy a Reel have no choice: both
    const want = talking ? "video" : !choosing ? "both" : pick === "photos" ? "image" : pick === "mix" ? "both" : "video";
    const had = fresh0 ? [] : media;
    const got = await pickInOrder({ kind: want, limit: Math.max(1, 30 - had.length) }); // in the order tapped ("In my order")
    if (!got) return;
    // the very same file twice: out at once, before any work on it
    const keyOf1 = (m: ImagePicker.ImagePickerAsset) => m.assetId || m.uri, seen = new Set(had.map(keyOf1));
    const fresh = got.filter((m) => { const k = keyOf1(m); if (seen.has(k)) return false; seen.add(k); return true; });
    if (fresh.length < got.length) tell(words("Same clip already added, removed"), "info");
    if (!fresh.length) return;
    const list = [...had, ...fresh].slice(0, 30);
    setMedia(list);
    // one long talk (over 3 min) is made into several Reels: only the moments picked are read, never the whole video
    if (talking && list.length === 1 && (list[0].duration ?? 0) / 1000 > TALK_ONE_MAX) return;
    void later(() => readClips(list));
  }
  // Several Reels: a moment cut out of the long video on this phone, read, then made as a Talking Reel at once
  const makeMoment = useRef(false);
  async function takeMoment(m: Moment) {
    const long = media[0];
    if (!long) return;
    const cut = await cutMoment(long.uri, m);
    const clip: ImagePicker.ImagePickerAsset = { uri: cut.uri, width: cut.w, height: cut.h, type: "video", duration: Math.round(cut.seconds * 1000), fileName: `${m.title.slice(0, 40)}.mp4`, mimeType: "video/mp4", assetId: null };
    setSettings((o) => ({ ...o, way: "one" }));
    setMedia([clip]); makeMoment.current = true;
    await later(() => readClips([clip]));
  }
  useEffect(() => {
    if (!makeMoment.current || working || !media.length || media.some((m) => clipState[m.uri] === "wait")) return;
    makeMoment.current = false;
    if (media.every((m) => clipState[m.uri] === "ok")) void makeNow.current();
  }, [media, working, clipState]);
  // Next after the clips: Free or Add more credits (a plan without Shubix AI), or Shubix AI's question and its work on the Making screen; the
  // draft saved, then the editor with the Reel. Without the engine (Expo Go) the clips play in turn.
  // too little good video for the Reel: nothing was taken; more clips, or a Reel as long as they are
  async function tooShort(have: number, need: number, short: ShortReel | null = null): Promise<"stop" | "go"> {
    // very little video (2 to 5 s): the Reel the song asks for (short.ts), slow motion under a slow song
    const secs = short ? short.len : Math.floor(have), can = !!short || secs >= 5;
    // "Make the Reel as long as my clips" (on by default): no question, the rest of the song is left out
    const v = can && settings.fit !== false ? 1 : await askAction({ title: words(photos ? "Not enough photos" : "Not enough clips"), body: photos ? words("Your photos fill {h} s. Your Reel is {n} s. No credits were used.", { h: Math.floor(have), n: Math.round(need) }) : words("Your clips have {h} s of good video. Your Reel is {n} s. No credits were used.", { h: Math.floor(have), n: Math.round(need) }), ok: words(photos ? "Add photos" : "Add clips"), ...(can ? { cancel: words("Make a {h} s Reel", { h: Math.round(secs) }) } : {}) });
    if (v === 0) { void addMedia(); return "stop"; }
    if (v !== 1 || !can) return "stop";
    lengthChosen.current = true;
    if (now.current.music) await lengthTo(secs); else { setLength(secs); lengthLater.current = secs; }
    await new Promise((ok) => setTimeout(ok, 0));
    return "go";
  }
  /* "Make the Reel as long as my clips" (on): the clips decide the length. Good video shorter than the song: the Reel is that
   * long (the song's best part); as long or longer: the whole song; much longer: the person chooses (a longer song, fewer
   * clips, or Shubix picks the best). 2 to 5 s: the Reel the song asks for (slow motion under a slow song). Less than 2 s: more clips. */
  async function fitLength(have: number, short: ShortReel | null = null, take = 0): Promise<"stop" | "go"> {
    const secs = Math.floor(have), full = now.current.music?.duration || song?.duration || 0;
    if (secs < 5 || !full) return tooShort(have, length || full, full ? short : null);
    const key = `${secs}:${Math.round(full)}`;
    // more video than song is the usual Beat Reel (the review with ChatGPT, 2026-11-20): no question, Shubix picks the best
    // moments for the song (in the clips' order when "In my order"), and the popup says so
    if (secs > full * 1.1 && longOk.current !== key) {
      const fmt = (s: number) => { const r = Math.round(s); return r >= 60 ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")} min` : `${r} s`; };
      tasks.note(words("Your song is {s} and your clips have {c} of good video: Shubix picks the best moments for it.", { s: fmt(full), c: fmt(secs) }));
      longOk.current = key;
    }
    // the Reel is as long as the clips, one clip too (2026-12-01): the code never slows them down to fill the song
    const reach = secs;
    const target = reach < full * 0.95 ? reach : 0;   // 0: the whole song
    if (target !== length) { lengthChosen.current = true; if (now.current.music) await lengthTo(target); else { setLength(target); lengthLater.current = target || -1; } await new Promise((ok) => setTimeout(ok, 0)); }
    return "go";
  }
  makeNow.current = make;
  async function make() {
    stopped.current = false;
    if (me?.authEnabled !== false && !signedIn) { signInFirst.current = true; router.push({ pathname: "/login", params: { back: "1" } }); return; }
    await askNotify(); // first Reel only: may we tell you when it's ready (it can finish while you're away)
    // the Making page from here on, and the screen stays on
    setMakingOn(true); keepAwake(true, words("Shubix is making your Reel"));
    try { await makeReel(); } finally { keepAwake(false); setMakingOn(false); tasks.note(""); tasks.mode(""); }
  }
  async function makeReel() {
    // a Reel was made here: nothing changed, the same Reel; changed, a new Reel is asked for (it costs credits), or the old one stays
    const sig = `${keyOf(media)};${song?.uri ?? ""};${start};${length}`, old = madeReel.current;
    if (old && old.sig === sig) return void router.push({ pathname: "/editor", params: { id: old.id } });
    const again = !!old && (await engine.aiOn().catch(() => false));
    // changed after a Reel was made, with Shubix AI on: asked first, as the website's (studio engine.ts changeGate): a new
    // Reel (its credits next) or the old Reel as it was (nothing changes, no credits); closed: stays here
    if (again) {
      const v = await askAction({ title: words("You changed your Reel"), body: words("Your song or clips are different now. Make a new Reel with these changes? Keeping the old Reel changes nothing and uses no credits."),
        ok: words("Make new Reel"), cancel: words("Keep old Reel") });
      if (v === 1) return void router.push({ pathname: "/editor", params: { id: old.id } });
      if (v !== 0) return;
      draft.current = `draft-${Date.now()}`; kept.current = { uris: [], clips: [] }; keptBy.current = new Map(); copied.current = 0; read.current = null;
    }
    // (a plan without Shubix AI: no offer in between, Make Reel makes the Reel in one popup; the plans are on the screen)
    // too few credits: said at once, before any waiting; without a plan the Reel can still be made by the phone's own edit, on a plan it waits for credits
    const p = engineOn && (song || talking) ? await engine.aiPrice().catch(() => null) : null;
    if (p) setPrice(p);   // the Making screen reads it: an earlier check that failed left it empty, and it said "Free edit" over a Shubix AI Reel
    // the Free edit chosen (here or in the credits popup below): no credits are asked about or said, as the website's aiGate (data-how="free")
    let freeWay = how === "free";
    // too few credits: the question and what its answer does, from the shared flow (Shared/core make-flow.ts lowCredits),
    // as the website's studio aiGate asks it
    const low = !freeWay && p?.on ? lowCredits({ cost: p.cost ?? 0, balance: p.balance ?? null, paid: !!p.paid }) : null;
    if (low) {
      const v = await askAction({ title: words(low.title.t, low.title.v), body: words(low.body.t, low.body.v), ok: words(low.ok.t, low.ok.v), ...(low.no ? { cancel: words(low.no.t) } : {}) });
      const next = lowCreditsNext(low.kind, v === 0 ? "ok" : v === 1 ? "no" : "closed");
      if (next.credits) router.push("/credits");
      if (!next.free) return;
      freeWay = true; setHow("free");   // Free edit picked in the popup: the Making screen and Your Reel is ready say Free edit
    } else {
      // Shubix AI's price while it is made (Shared/core make-flow.ts creditNote): nothing for the Free edit; "If it fails"
      // is said once, in the note under the steps
      const n = creditNote({ how: freeWay ? "free" : "ai", on: !!p?.on, cost: p?.cost ?? 0, balance: p?.balance ?? null });
      if (n) tasks.note(words(n.t, n.v));
    }
    // too few clips can be said now: their lengths are known (photos fit any length)
    if (engineOn && song && media.every((m) => m.type !== "image" && m.duration)) {
      const have = media.reduce((t, m) => t + (m.duration ?? 0) / 1000, 0), need = length || now.current.music?.duration || song.duration || 0;
      if (settings.fit === false && need && have < need * 0.95 && (await tooShort(have, need)) === "stop") return;   // (on: after the reading, fitLength)
    }
    // what is still being read behind the screen: the popup shows it now
    await queue.current; await new Promise((ok) => setTimeout(ok, 0));
    if (engineOn && song && !now.current.music) {
      if (songStopped.current && !(await notDone(words("Your song's beat check did not finish.")))) return;
      if (!(await hear(song))) return;
      await new Promise((ok) => setTimeout(ok, 0));
    }
    if (read.current?.key !== keyOf(media)) {
      if (askAgain.current && !(await notDone(words("Your clips' analysis did not finish.")))) return;
      if (!(await readClips(media))) return;
    }
    // what the reading found, before Shubix AI and before any credits: a clip left out, too little good video
    if (lengthLater.current) { const n = lengthLater.current; lengthLater.current = 0; await lengthTo(n === -1 ? 0 : n); await new Promise((ok) => setTimeout(ok, 0)); }
    const bad = media.filter((m) => clipBad.current[m.uri] === "bad").length;
    if (bad && badTold.current !== bad && seenBad.current !== bad) {
      const v = await askAction({ title: words(bad > 1 ? "{n} clips could not be read" : "{n} clip could not be read", { n: bad }), body: words("They are left out of your Reel. No credits were used."), ok: words("Continue without them"), cancel: words("Go back") });
      if (v !== 0) return;
      badTold.current = bad;
    }
    if (engineOn && song) {
      const f = await engine.footage(settings.order).catch(() => null);   // (for the order chosen: In my order uses less of each clip)
      // very little video: the Reel the song asks for, with no "add more clips" (2 s of good video and up)
      const full = now.current.music?.duration || song?.duration || 0;
      const short = f && f.have < SHORT_REEL.enough && full ? shortReelFor(f.exact ?? f.have, f.period ?? 0, full) : null;
      if (f && settings.fit !== false && kind !== "talking") { if ((await fitLength(f.have, short, f.clips === 1 && kind === "music" ? (f.exact ?? f.have) : 0)) === "stop") return; }
      else if (f && f.need && f.have < f.need * 0.95 && (await tooShort(f.have, f.need, short)) === "stop") return;
    }
    // the clips' small copies for the editor's player (made while the Reel was made); the export reads the clips
    const withPreviews = async (list: ProjectClip[]) => {
      const names = read.current!.names; if (!names.length) return list;
      tasks.update("flow", null, words("Making the preview smooth…"));
      const pv = await engine.previews();
      return list.map((c, i) => { const f = pv[names[i]]; return f && c.kind === "video" ? { ...c, preview: f.startsWith("file://") ? f : `file://${f}` } : c; });
    };
    const id = draft.current, { sources: read0 } = read.current!, style = styleNow(), { music: heardMusic, start: at, length: long } = now.current;
    let clips = read.current!.clips, studio = false, talkAudio: string | undefined, talkDone: TalkDone | undefined, caps: CapLine[] = [];
    try {
      if (engineOn && talking) {
        // a Talking Reel, as the website makes it: the voice with its pauses cut (Pauses), the song quietly under it
        // (Music under voice), captions of what is said, the video as it was filmed; its sound is the Reel's own
        stage.current = "ai"; making.current = true; setStep("analyse");
        // Making your Talking Reel (the website's talking Making screen): its own title, line and steps
        tasks.mode("talk"); tasks.start("flow", "ai", words("Making your Talking Reel"), words("Hearing every word"));
        await engine.choose({ aspect: settings.aspect });
        if (again) await engine.newReel();
        const said = await engine.talk({ pace: settings.pace, music: song ? Number(settings.under) || 0 : 0, captions: settings.captions !== false, lang: settings.capLang ?? "", words: !!settings.broll, dub: settings.dub ?? "",
          aiCaps: settings.aiCaps !== false, script: settings.script ?? "" });
        caps = said.caps ?? [];   // the captions as the phone draws them (Shubix AI's design in them)
        tasks.start("finish", "ai", words("Making your Talking Reel"));   // (Making's last step: see Tasks.tsx TALK_FINISH)
        // how long each part after the talk takes, in the phone's log as the AI calls are (owner's phone 2026-12-19: the
        // Making screen stayed at 92% after the pauses were cut, with no call waiting on the server)
        let t0 = Date.now(); const took = (what: string) => { console.warn("Making", what, `${((Date.now() - t0) / 1000).toFixed(1)} s`); t0 = Date.now(); };
        // what Shubix did to the talk, for Your Reel is ready (board TV-Phone 7)
        if (said.done) talkDone = { ...said.done, lang: CAP_LANG_NAMES[settings.capLang ?? ""] ?? "" };
        spent.current = !!price?.on; const went = await engine.ai(); spent.current = false; took("Shubix AI");
        if (!went && again && making.current) { making.current = false; tasks.clear("flow"); tasks.clear("finish"); setStep("clips"); return void keepOldReel(old); }
        if (!went || !making.current) { making.current = false; tasks.clear("flow"); tasks.clear("finish"); setStep("clips"); return; }
        const sources = await withPreviews(read0); took("previews");
        const done = await engine.ready(id);
        // a Talking Reel's edit is its talk (the engine gives no shots for it: editBrain editOf): the Reel keeps its video
        // clips, as they were picked (the empty list stopped every Talking Reel at "could not be made", 2026-12-19)
        const shots = shotsOf(done.state.edit, sources.length ? sources : clips);
        clips = shots.length ? shots : sources.length ? sources : clips; studio = true; took(`ready (${clips.length} clips)`);
        const mix = await engine.talkMix(`${id}-talk.wav`); took("voice mixed");
        if (mix) talkAudio = await keepPickedFile(id, mix.startsWith("file://") ? mix : `file://${mix}`, `${id}-talk.wav`);
      } else if (engineOn && now.current.music) {
        stage.current = "ai"; making.current = true; setStep("analyse");   // (the cards stop playing: another step)
        tasks.start("flow", "ai", words("Shubix at work"), words("Getting your Reel ready…"));
        await engine.choose({ order: settings.order, fit: settings.fit !== false, text: settings.text ?? "none", aspect: settings.aspect, mode: style || "auto" }); // (the length and the part are set already)
        if (again) await engine.newReel();
        spent.current = how !== "free" && !!price?.on; const went = await engine.ai(how === "free" && !!price?.on); spent.current = false;
        if (!went && again && making.current) { making.current = false; tasks.clear("flow"); setStep("clips"); return void keepOldReel(old); }   // Shubix AI's question closed: the old Reel
        if (!went || !making.current) { making.current = false; tasks.clear("flow"); setStep("clips"); return; }
        const sources = await withPreviews(read0);
        clips = shotsOf((await engine.ready(id)).state.edit, sources.length ? sources : clips); studio = true;
      } else clips = clips.map((c) => ({ ...c, speed: { fast: 1.25, smooth: 0.8, "": 1 }[style] }));
      // Stop making? still open: its answer first; Stop: the Reel is not opened (cancelWork put the clips step back)
      if (stopOpen.current) await stopOpen.current.catch(() => undefined);
      if (stopped.current) return;
      const audioUri = talkAudio ?? (song ? await keepPickedFile(id, song.uri, `${song.name}.m4a`) : undefined);
      const when = new Date().toISOString();
      await saveProject({ id, title: words(KINDS[kind].title), kind, clips, audioUri, audioName: talkAudio ? words("Your voice") : song?.name, overlays: [], ...(heardMusic && !talkAudio ? { music: heardMusic } : {}), studio, createdAt: when, updatedAt: when, status: "draft",
        ...(params.templateId ? { templateId: params.templateId } : {}), settings: { start: talkAudio ? 0 : at, length: long, ...settings, ...(wish ? { wish } : {}), ...(talkDone ? { talkDone } : {}), ...(caps.length ? { caps } : {}),
          // not made by Shubix AI (the Free edit, or Shubix AI off): Your Reel is ready says so (the website's S.free)
          ...(studio && (freeWay || !p?.on) ? { free: true } : {}) } });
      if (old && old.id !== id) { await removeProject(old.id); forgetKeptFiles(old.id); }
      madeReel.current = { id, sig: `${keyOf(media)};${song?.uri ?? ""};${at};${long}`, media, song, start: at, length: long, kept: kept.current };
      void AsyncStorage.removeItem(DRAFT);
      await queryClient.invalidateQueries({ queryKey: ["drafts"] });
      // the last step ticked when all of it is done, seen for a moment, then Your Reel is ready
      if (talking) { tasks.done("finish", words("Your Reel is ready")); await new Promise((ok) => setTimeout(ok, 700)); }
      making.current = false; tasks.clear("flow"); tasks.clear("finish");
      notifyAway(words("Your Reel is ready"), words("Open Shubix to see it"), "/");
      setStep("clips"); router.push({ pathname: "/editor", params: { id, made: "1", ...(talkAudio && settings.broll ? { broll: "1" } : {}) } }); // back from the editor: the clips again (made: Shubix just made it)
    } catch (e) {
      // the real reason in the phone's log (the popup says only our own words)
      console.warn("Making failed", (e as Error)?.message ?? String(e), ((e as Error)?.stack ?? "").split("\n").slice(0, 4).join(" | "));
      const gone = !making.current; making.current = false; tasks.clear("flow"); tasks.clear("finish"); setStep("clips");
      // a popup with Retry (Make Reel again, from where it is) and Close (the clips, nothing lost)
      if (!gone && (await askAction({ title: words("Your Reel could not be made"), body: errorMessage(e), ok: words("Retry"), cancel: words("Close") })) === 0) void make();
    }
  }

  // Shubix AI's price and the balance, on the screen before Make Reel (pressing it is the answer)
  useEffect(() => { if (step !== "intro" && step !== "analyse" && focused && engineOn) void engine.aiPrice().then(setPrice).catch(() => setPrice(null)); }, [step, focused]); // eslint-disable-line react-hooks/exhaustive-deps
  // a clip that could not be read: said on its card and above Make Reel at once, so no popup after the wait (the review with ChatGPT)
  const badNow = media.filter((m) => clipState[m.uri] === "bad").length; seenBad.current = badNow;
  const priceLine = !price?.on ? "" : !price.cost ? words("Shubix AI: included in your plan") : price.balance === null ? words("Shubix AI: {n} credits", { n: price.cost }) : words("Shubix AI: {n} credits · You have {b}", { n: price.cost, b: price.balance });
  // what the person chose stays: an app that was closed can go on from it
  useEffect(() => {
    if (!media.length && !song) return;
    void AsyncStorage.setItem(DRAFT, JSON.stringify({ id: draft.current, saved: Date.now(), media, song, length, start, settings, wish, ref: refUri.current ? { uri: refUri.current, name: refInfo?.name ?? song?.name ?? "" } : undefined })).catch(() => undefined);
  }, [media, song, length, start, settings, wish]); // eslint-disable-line react-hooks/exhaustive-deps
  // the first screen: a new Reel asked for in the editor; a Reel left unfinished; else the intro, the first time only
  useEffect(() => {
    const seed = takeNewReelSeed();
    if (seed) {
      setPick("videos"); setMedia(seed.media); setSong(seed.song as Song | null); setLength(seed.length); setStep("clips"); lengthChosen.current = true;
      void later(async () => { if (seed.song) await hear(seed.song as Song); setStart(seed.start); return readClips(seed.media, seed.song as Song | null); });
      return;
    }
    void (async () => {
      const left = params.templateId ? null : await AsyncStorage.getItem(DRAFT).catch(() => null);
      if (left) {
        const d = JSON.parse(left) as { id: string; saved?: number; media: ImagePicker.ImagePickerAsset[]; song: Song | null; length: number; start: number; settings: ClipSettings; wish: string; ref?: { uri: string; name: string } };
        // as the website's (studio engine.ts resumeOffer): its words, what waits (clips, when it was saved), never over a Reel
        // already begun here
        // (the question and its words: Shared/core make-flow.ts resumeAsk, as the website's)
        const say = (x: { t: string; v?: Record<string, string | number> }) => words(x.t, x.v), ago = agoWords(d.saved ?? Date.now());
        const r = resumeAsk({ name: words("Your Reel"), clips: d.media.length, ago: say(ago) });
        const v = await askAction({ title: say(r.title), body: say(r.body), list: r.list.map(say), ok: say(r.ok), cancel: say(r.cancel) });
        if (v === 0) {
          draft.current = d.id; if (kind === "copy" && d.ref) refUri.current = d.ref.uri;   // (Match a Reel: its Reel is read again, its style shows over the clips)
          setMedia(d.media); setSong(d.song); setLength(d.length); setSettings(d.settings); setWish(d.wish ?? ""); setStep("clips"); lengthChosen.current = true;
          void later(async () => {
            // (a Reel with no song of its own: its style is read by itself)
            if (kind === "copy" && d.ref && d.song?.uri !== d.ref.uri) { startFresh(); await readRef({ uri: d.ref.uri, name: d.ref.name, duration: 0 }); }
            if (d.song && await hear(d.song)) { if (d.length) await engine.choose({ length: d.length }).catch(() => undefined); if (d.start) setStart((await engine.part(d.start).catch(() => ({ start: d.start }))).start); }
            return d.media.length && !(talking && d.media.length === 1 && (d.media[0].duration ?? 0) / 1000 > TALK_ONE_MAX) ? readClips(d.media, d.song) : false;
          });
          return;
        }
        if (v === 1) void AsyncStorage.removeItem(DRAFT);
      }
      // (Vlog and Match a Reel: their start every time, as the website: ClipsFinder, and Match's first button picks the Reel)
      if (!talking && kind !== "copy" && (introSeen() ?? await AsyncStorage.getItem("create-intro-seen").catch(() => null))) go(order[1]);
      else markIntroSeen();
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the bottom button: its words say what it waits for while it is off (the website's flow.ts)
  const needSong = kind !== "talking";
  const button = {
    intro: { title: words(kind === "copy" ? "Pick the Reel to match" : talking ? TALK_START.button : "Let's start"), on: true, press: () => (kind === "copy" ? void pickRef() : talking ? (go("clips"), void addMedia()) : go(order[1])) },
    choose: { title: words(kind === "copy" ? (!song ? "Add your song to continue" : "Next") : media.length ? (photos ? "Back to your photos" : "Back to your clips") : photos ? "Next: your photos" : "Next: your clips"), on: !!song, press: () => go("clips") },
    adjust: { title: words("Done"), on: true, press: () => go("clips") },
    clips: { title: words(!media.length ? (talking ? TALK_START.button : "Make my Reel") : talking ? "✦ Make the Reel" : needSong && !song ? "Add your song first" : kind === "copy" && how === "ai" ? "✦ Match with Shubix AI" : (kind === "music" || kind === "copy") ? makeButton(how) : "Make Reel"), on: !!media.length && (!needSong || !!song), press: () => void make() },
    analyse: null,
  }[step];
  // Match a Reel: its own screens over the steps (reading it, its style found)
  const matchButton = kind === "copy" && refView === "read" ? { title: words("Cancel"), on: true, press: () => { setRefView(null); go("intro"); } }
    : kind === "copy" && refView === "style" ? { title: words(media.length ? "Back to your clips" : "Next: your clips"), on: true, press: () => void styleNext() } : null;
  // Several Reels: each moment has its own ✦ Make, no bottom button (the website's ClipsFinder)
  const talkSecs = media.reduce((a, m) => a + (m.duration ?? 0) / 1000, 0);
  const talkMany = talking && step === "clips" && engineOn && media.length === 1 && (talkSecs > TALK_ONE_MAX || (settings.way === "many" && talkSecs >= TALK_MANY_MIN));
  const bottom = talkMany ? null : matchButton ?? button;
  const title = kind === "copy" && refView ? words(refView === "read" ? "Reading the Reel" : "Style found") : { intro: words(talking ? TALK_START.title : KINDS[kind].title), choose: kind === "copy" ? words("Music") : words("Your song"), adjust: words("Your song"), clips: words(talking ? (media.length ? "Your Reel" : "Your video") : "Add your clips"), analyse: "" }[step];
  if (makingOn) return <View className="flex-1 bg-background" onLayout={() => markShown(pathNow)}><MakingScreen how={makingHow(how, !!price?.on)} steps={makingSteps(makingHow(how, !!price?.on))}
    noteFor={(spent) => { const n = makingNote({ how: makingHow(how, !!price?.on), spent }); return words(n.t, n.v); }} onCancel={() => void askStop()} words={words} /></View>;
  return (
    <View className="flex-1 bg-background" onLayout={() => markShown(pathNow)}>
      <FlowGlows width={winW} />
      <FlowHead title={title} at={step === "intro" && (talking || kind === "copy") ? 0 : { intro: 1, choose: 1, adjust: 1, clips: 2, analyse: 3 }[step] ?? 1} onBack={back} credits={price?.on ? price.balance ?? null : null} />
      <KeyboardScroll className="flex-1" contentContainerClassName="px-4 pb-[64px] pt-2" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        {kind === "copy" && refView === "read" && <MatchReading uri={refUri.current} what={refProg.what} p={refProg.p} reading={refProg.reading || !refInfo} textsBusy={!!refInfo?.textsBusy} />}
        {kind === "copy" && refView === "style" && refInfo && <StyleFound info={refInfo} ownSong={ownSong} onChange={() => void pickRef()} onWords={(on) => { setRefInfo((o) => o && { ...o, words: on }); void engine.refWords(on); void AsyncStorage.setItem("shubix.refWords", on ? "1" : "0").catch(() => undefined); }}
          onSong={() => { setRefView(null); setFromVideo(false); void choose(() => pickSong()); }} />}
        {kind === "copy" && refView ? null : <>
        {step === "intro" && (kind === "copy" ? <MatchStart /> : talking ? <TalkStart onPick={() => { go("clips"); void addMedia(); }} /> : <FlowIntro kind={kind} />)}
        {/* Vlog / Talking video (board TV-Phone 2-3): its video heard, then Your Reel with every choice before making */}
        {step === "clips" && talking && media.length > 0 && (working || media.some((m) => clipState[m.uri] === "wait")
          ? <TalkHearing uri={media[0].uri} name={media.length > 1 ? words("{n} clips", { n: media.length }) : media[0].fileName ?? words("Your video")} heard={false} />
          : <TalkReel uri={media[0].uri} name={media[0].fileName ?? words("Your video")} seconds={media.reduce((a, m) => a + (m.duration ?? 0) / 1000, 0)} clips={media.length} settings={settings}
              onSettings={(x) => setSettings((o) => ({ ...o, ...x }))} onAnother={() => void addMedia(true)}
              onMoment={engineOn ? takeMoment : undefined} onSignIn={() => router.push({ pathname: "/login", params: { back: "1" } })} />)}
        {step === "choose" && <FlowChoose kind={kind} song={song} recent={recent} busy={reading} fromVideo={fromVideo} onPick={() => { setFromVideo(false); void choose(() => pickSong()); }} onPickReel={() => { setFromVideo(true); void choose(async () => { const s = await pickSong("video"); if (s) refUri.current = s.uri; return s; }); }} onRecent={(s) => void pickRecent(s)} onForget={(uri) => { setRecent((r) => r.filter((s) => s.uri !== uri)); if (song?.uri === uri) setSong(null); }} />}
        {step === "adjust" && song && <FlowAdjust song={song} music={music} onChange={() => { setFromVideo(false); void choose(() => pickSong()); }} length={length} start={start} onLength={(n) => void lengthTo(n)} onStart={(t) => void partFrom(t)} locked={settings.fit !== false && kind !== "talking"} onAuto={kind === "talking" ? undefined : (fit) => setSettings((x) => ({ ...x, fit }))} hasClips={media.length > 0} />}
        {step === "clips" && kind === "copy" && refInfo && <RefBar info={refInfo} song={ownSong} onPress={() => setRefView("style")} />}
        {step === "clips" && kind === "copy" && refInfo && <ShotsStrip shots={refInfo.shots} clips={media.length} onChat={() => setChat(true)} />}
        {/* Match a Reel, its Reel still being read (a draft picked up again): that, not a song bar (2026-12-19: "match1 · from 0:00"
            showed as a Beat Reel's song until its style came) */}
        {step === "clips" && kind === "copy" && !refInfo && !!refUri.current && (
          <View className="mb-3 flex-row items-center gap-2.5 rounded-2xl border border-foreground/10 bg-surface px-3 py-2.5">
            <LoaderIcon size={20} />
            <Text numberOfLines={1} className="min-w-0 flex-1 text-[13px] font-bold text-foreground">{words("Reading the Reel")}</Text>
          </View>
        )}
        {step === "clips" && song && needSong && !(kind === "copy" && (refInfo || refUri.current)) && (
          // (board BS-Phone 2: the song as a bar on top: its name and part, Auto or the length; a tap goes back to it)
          <Pressable onPress={() => go("adjust")} accessibilityRole="button" accessibilityLabel={words("Change")} className="mb-3 flex-row items-center gap-2.5 rounded-[14px] border border-foreground/10 bg-foreground/[0.05] px-2.5 py-2 active:opacity-80">
            {music ? <Beats count={5} height={20} /> : <LoaderIcon size={20} />}
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[13.5px] font-bold text-foreground">{song.name}{music ? ` · ${words("from")} ${clock(start)}` : ""}</Text>
              <Text numberOfLines={1} className="text-[11px] text-foreground/45">{!music ? words("Shubix is reading your song: beats, drops and the best part…") : settings.fit !== false ? <><Text className="font-bold text-accent">✦ {words("Auto")}</Text> · {words("as long as your clips")}</> : words("{len} s", { len: String(Math.round(length)) })}</Text>
            </View>
            <Text className="text-[12.5px] font-bold text-muted">›</Text>
          </Pressable>
        )}
        {step === "clips" && !(talking && media.length > 0) && <FlowClips kind={kind} pick={pick} onTab={(p) => { setPick(p); setMedia((m) => m.filter((x) => pickTakes(p, mediaKindOf(x)))); }} media={media} states={media.map((m) => clipState[m.uri])} bests={media.map((m) => clipBest[m.uri])} onAdd={() => void addMedia()} onRemove={(i) => setMedia((m) => m.filter((_, j) => j !== i))} onMove={(from, to) => setMedia((m) => { const list = [...m], [one] = list.splice(from, 1); list.splice(to, 0, one); return list; })} play={focused && !working && step === "clips"} settings={settings} onSettings={(s) => setSettings((o) => ({ ...o, ...s }))} onChat={() => setChat(true)} reelSecs={length || undefined} />}
        {step === "clips" && (kind === "music" || kind === "copy") && media.length > 0 && !(kind === "copy" && refView) && (
        // How to make it (board BS-Phone 2): Shubix AI or the Free edit, chosen in gold
        <View accessibilityRole="radiogroup" className="mt-2.5 flex-row gap-2">
          {([["ai", "✦ Shubix AI", price?.cost ? `${price.cost} ${words(price.cost === 1 ? "credit" : "credits")}` : words("In your plan"), "Best moments, beat transitions, captions, colour"], ["free", words("Free edit"), words("Free"), "A quick cut on the beat, now"]] as const).map(([k, t, tag, sub]) => (
            // the website's HOW_BTN: the radio dot, the name with its tag (gold credits, teal Free), what it does under it
            <Pressable key={k} onPress={() => setHow(k)} accessibilityRole="radio" accessibilityState={{ checked: how === k }} style={{ flex: k === "ai" ? 1.25 : 1, borderWidth: how === k ? 2 : 1 }} className={`flex-row items-start gap-2 rounded-[14px] px-2.5 py-[9px] ${how === k ? "border-accent bg-accent/10" : "border-foreground/[0.16] bg-foreground/[0.05]"}`}>
              <View style={{ width: 18, height: 18, marginTop: 1, borderRadius: 9, borderWidth: how === k ? 5 : 2 }} className={how === k ? "border-accent" : "border-foreground/[0.16]"} />
              <View className="min-w-0 flex-1">
                <View className="flex-row flex-wrap items-center gap-[5px]">
                  <Text className="text-[13px] font-bold text-foreground">{k === "ai" ? <><Text className="text-accent">✦</Text> Shubix AI</> : t}</Text>
                  <View className={`rounded-md px-1.5 py-0.5 ${k === "free" ? "bg-[#2ee6b0]/[0.18]" : "bg-accent/20"}`}><Text className={`text-[10px] font-extrabold ${k === "free" ? "text-[#2ee6b0]" : "text-accent"}`}>{tag}</Text></View>
                </View>
                <Text className="mt-0.5 text-[11.5px] text-muted">{words(sub)}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
        </>}
      </KeyboardScroll>
      {/* ✦ Chat with Shubix AI (the boards): a small gold button over the bottom; the chat opens as a sheet */}
      {step !== "intro" && step !== "analyse" && step !== "clips" && !(kind === "copy" && refView) && !talking && (
        <Pressable onPress={() => setChat(true)} accessibilityRole="button" className="mb-2 mr-4 h-[42px] justify-center self-end overflow-hidden rounded-[14px] px-[15px] active:opacity-80"><Gold /><Text className="text-[13.5px] font-extrabold text-on-accent">✦ {words("Chat with Shubix AI")}</Text></Pressable>
      )}
      {/* the website's CHAT sheet (bx.ts): the scrim .55, up to 78% of the screen or 560, 22px top corners, the sheet colour,
          the grab line; ✕, the title and the credits in its head */}
      <Modal visible={chat} transparent animationType="slide" onRequestClose={() => setChat(false)} statusBarTranslucent>
        <Pressable className="flex-1 justify-end" style={{ backgroundColor: "rgba(0,0,0,0.55)" }} onPress={() => setChat(false)} accessibilityLabel={words("Close")}>
          <Pressable onPress={() => undefined} className="rounded-t-[22px] px-4 pt-2" style={{ height: kb ? Math.min(560, winH - kb - insets.top - 40) : Math.min(winH * 0.78, 560), marginBottom: kb ? kb + 16 : 0, backgroundColor: lightLook ? "#ffffff" : "#17141f", paddingBottom: kb ? 12 : 16 + insets.bottom,
            shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 40, shadowOffset: { width: 0, height: -10 }, elevation: 24 }}>
            <View className="mb-1.5 h-1 w-10 self-center rounded-[2px] bg-foreground/[0.16]" />
            <View className="flex-1"><AskShubix sheet place={step === "clips" ? "clips" : "song"} credits={price?.balance ?? null} onClose={() => setChat(false)}
              hi={step === "clips" ? "Hi, I'm Shubix AI. Tell me how your Reel should feel and I'll make it that way." : song ? "Hi, I'm Shubix AI. Want a different part of the song, or a feel for the Reel? Tell me." : "Hi, I'm Shubix AI. Tell me the feel you want for your Reel, then add your song: I find its beats and the best part."} onAsk={(t) => { setWish((w) => `${w} · ${t}`.replace(/^ · /, "").slice(-800)); return words("Got it! I'll edit your Reel this way as soon as it is made."); }} /></View>
            <Text className="mt-2.5 text-center text-[11.5px] text-foreground/45">{words(step === "clips" ? "Your words are used when Shubix AI makes the Reel." : "Shubix AI remembers this chat on Your clips and while making.")}</Text>
          </Pressable>
        </Pressable>
      </Modal>
      {/* the website's FOOT: the page fading into the bottom, the button, the line under it (bx.ts UNDER) */}
      {bottom && <View className="gap-1.5 px-4 pt-3" style={{ paddingBottom: Math.max(12, insets.bottom + 4) }}><LinearGradient pointerEvents="none" colors={["transparent", look.background, look.background]} locations={[0, 0.28, 1]} style={{ position: "absolute", left: 0, right: 0, top: -24, bottom: 0 }} />{step === "clips" && badNow > 0 && <Text className="text-center text-[12.5px] font-semibold text-warning">{words(badNow > 1 ? "{n} clips couldn't be read and will be left out. Remove them or continue without them." : "1 clip couldn't be read and will be left out. Remove it or continue without it.", { n: String(badNow) })}</Text>}<Button full size="xl" title={bottom.title} variant={kind === "copy" && refView === "read" ? "secondary" : undefined} disabled={!bottom.on} onPress={() => { Keyboard.dismiss(); bottom.press(); }} />{step === "intro" && talking && <Text className="text-center text-[11.5px] leading-[16px] text-muted">{words(TALK_START.under)}</Text>}{step === "clips" && !(kind === "copy" && refView) && ((kind === "music" || kind === "copy") && price?.on && media.length > 0 ? <Text className="text-center text-[11.5px] text-foreground/45">{words(how === "ai" && !price.cost ? "In your plan · a failed Reel costs nothing" : makeLine(how, price.cost, price.balance ?? 0, "phone"))}</Text> : !!priceLine && <Text className="text-center text-[11.5px] text-foreground/45">{priceLine}</Text>)}{step === "clips" && !media.length && !talking && <Text className="text-center text-[11.5px] text-foreground/45">{words(photos ? "Add your photos first" : "Add your clips first")}</Text>}{kind === "copy" && refView === "style" && <Text className="text-center text-[11.5px] text-muted">{words(MATCH_NOTE)}</Text>}</View>}
    </View>
  );
}
