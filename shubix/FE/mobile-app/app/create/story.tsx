/* Story Maker in the Android app (the Story Maker canvas, approved 2026-12-14; the website's components/story/StoryMaker.tsx):
 * Start, Your story, Look and voice (Pictures, the picture style, the narrator, captions, your own clips or photos, a song),
 * then Making (the app's Making screen, its story steps) and the editor's "Your Reel is ready". The pictures and the
 * narration come from Shubix's server (lib/story.ts); the phone lays them out (brain reel.ts storyEdit) and exports. */
import { markShown } from "../../lib/wholeShown";
import { usePathname as usePathNow } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { BackHandler, Modal, Platform, Pressable, ScrollView, Switch, View } from "react-native";
import { KeyboardScroll, Text, TextInput } from "@mobile/ui-mobile";
import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type * as ImagePicker from "expo-image-picker";
import { useQueryClient } from "@tanstack/react-query";
import { useApi, useStudioText } from "@mobile/hooks";
import { Button, Icon, MakingScreen, askAction, tasks, tell, useColors } from "@mobile/ui-mobile";
import { STORY_EXAMPLES, STORY_LOOKS, STORY_MAX_LETTERS, STORY_MAX_SCENES, STORY_OPTIONS, STORY_POPUPS, STORY_START, STORY_STEP_NAMES, STORY_STYLES,
  scenesOf, sentencesOf, storyCost, storyCostLine } from "@mobile/core/lib/story-style";
import { errorMessage } from "@mobile/api-client";
import { PlanGate } from "../../components/templates/PlanGate";
import { FlowHead } from "../../components/organisms/CreateFlow";
import { HeroScene, StartHero } from "../../components/organisms/StartHero";
import { pickInOrder } from "../../components/organisms/Gallery";
import { engine, engineOn, keepAwake, serverCall, shotsOf } from "../../lib/engine";
import { keepPickedAssets, keepPickedFile, saveProject } from "../../lib/projects";
import { askNotify, notifyAway } from "../../lib/notify";
import { pickSong, type Song } from "../../lib/songs";
import { storyNarration, storyPictures } from "../../lib/story";
import { mobileApi } from "../../lib/api";

type View3 = "start" | "write" | "look";
type Voice = { key: string; label: string; gender?: string; provider?: string };
const TEXT_KEY = "shubix.story.text";
const GOLD = "#EBC66E";
const SCENES: [string, string, string][] = [["#ffb86b", "#4a2340", "#120a18"], ["#2fd6f0", "#0e3a4f", "#06121a"], ["#ff6fae", "#4b1238", "#14060f"]];
const voiceGroup = (v: Voice): string => (v.provider === "sarvam" ? "Indian voices" : "Any language");

export default function StoryScreen() {
  return <PlanGate href="/create/story"><StoryMaker /></PlanGate>;
}

function Scene({ i, style }: { i: number; style?: object }) {
  const c = SCENES[i % 3];
  return <LinearGradient colors={c} start={{ x: 0.4, y: 0 }} end={{ x: 0.6, y: 1 }} style={[{ position: "absolute", inset: 0 } as object, style]} />;
}

function StoryMaker() {
  const pathNow = usePathNow();   // (this page has drawn: the app's bars go, see wholeShown)
  const words = useStudioText(), look = useColors(), insets = useSafeAreaInsets(), queryClient = useQueryClient();
  const { me } = useApi(), signedIn = !!me?.user && me.user.emailVerified !== false;
  const [view, setView] = useState<View3>("start");
  const [text, setText] = useState("");
  const [style, setStyle] = useState("classical");
  const [styles, setStyles] = useState<{ id: string; name: string; free: boolean }[]>(STORY_STYLES.filter((s) => s.free));
  const [prices, setPrices] = useState({ voice: 0, picture: 0 });
  const [voices, setVoices] = useState<Voice[] | null>(null), [voice, setVoice] = useState(""), [voiceSheet, setVoiceSheet] = useState(false), [group, setGroup] = useState("");
  const [caps, setCaps] = useState(true);
  const [own, setOwn] = useState<ImagePicker.ImagePickerAsset[]>([]), [song, setSong] = useState<Song | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState("");
  // Make pressed: the Making page (its story steps) until the editor opens; a story cannot be stopped half way: no Cancel
  const making = useRef(false), [makingOn, setMakingOn] = useState(false), run = useRef(0);
  // Cancel on the Making page, as the website's (StoryMaker cancel): asked first; the story stays as written, credits already
  // used for the narration or the pictures do not come back; what is still running is dropped (its answer is not used)
  const stopStory = async () => {
    const v = await askAction({ title: words("Stop making your story?"), body: words("Your story stays as you wrote it. Credits already used for the narration or AI pictures do not come back."), ok: words("Stop"), cancel: words("Keep making"), keep: true });
    if (v !== 0 || !making.current) return;
    run.current++; making.current = false; engine.stop(); for (const k of ["pics", "voice", "build"]) tasks.clear(k);
    keepAwake(false); setMakingOn(false); tasks.mode("");
  };

  useEffect(() => { void AsyncStorage.getItem(TEXT_KEY).then((t) => { if (t) setText(t); }); }, []);
  useEffect(() => { void AsyncStorage.setItem(TEXT_KEY, text); }, [text]);
  // the styles, prices, voices and credits this person has (signed out: asked to sign in on Make)
  useEffect(() => {
    if (!signedIn) return;
    void (async () => {
      try { const j = await serverCall("/api/studio/story", { method: "GET", headers: {}, body: undefined }) as { styles?: typeof styles; prices?: typeof prices }; if (j.styles) setStyles(j.styles); if (j.prices) setPrices(j.prices); } catch { /* the free styles stay */ }
      try { const j = await serverCall("/api/studio/speak", { method: "GET", headers: {}, body: undefined }) as { voices?: Voice[] }; const list = j.voices ?? []; setVoices(list); setVoice((v) => (v && list.some((x) => x.key === v) ? v : list[0]?.key ?? "")); } catch { setVoices([]); }
      try { const c = await mobileApi.credits(); setBalance(c.enabled ? c.balance : null); } catch { /* unknown: the server decides */ }
    })();
  }, [signedIn]);
  useFocusEffect(useCallback(() => () => { tasks.mode(""); }, []));

  const sentences = sentencesOf(text), scenes = scenesOf(sentences.length);
  const styleRow = styles.find((s) => s.id === style), aiStyle = styleRow ? !styleRow.free : false;
  const cost = storyCost({ scenes, voice: prices.voice, picture: prices.picture, aiStyle, ownClips: own.length > 0, look: "pictures" });
  const voiceRow = voices?.find((v) => v.key === voice);
  const canNext = text.trim().length >= 10 && sentences.length > 0;

  async function make() {
    if (!engineOn) { tell(words("Making Reels needs the Shubix app.")); return; }
    if (!signedIn) {
      const v = await askAction({ title: words(STORY_POPUPS.signIn.title), body: words(STORY_POPUPS.signIn.body), list: [], ok: words(STORY_POPUPS.signIn.ok), cancel: words(STORY_POPUPS.signIn.cancel) });
      if (v === 0) router.push({ pathname: "/login", params: { back: "1" } });
      return;
    }
    if (!voice) { setVoiceSheet(true); return; }
    if (balance !== null && cost.total > balance) {
      const p = STORY_POPUPS.credits(cost.total, balance);
      const v = await askAction({ title: words(p.title), body: words(p.body), list: [], ok: words(p.ok), cancel: words(p.cancel) });
      if (v === 0) router.push("/credits");
      return;
    }
    if (making.current) return;
    making.current = true; setError("");
    await askNotify();
    const id = `draft-${Date.now()}`, mine = ++run.current;
    // stopped (Cancel): the rest is not done and nothing is saved
    const goOn = <T,>(v: T) => { if (run.current !== mine) throw new Error("stopped"); return v; };
    tasks.fresh(); tasks.mode("story"); setMakingOn(true); keepAwake(true, words("Shubix is making your story"));
    const say = (step: "pics" | "voice", p: number, detail?: string) => tasks.update(step, p, detail ? words(detail) : undefined);
    try {
      // 1. the pictures (or your own clips and photos)
      let assets: ImagePicker.ImagePickerAsset[] = own, per = 0;
      tasks.start("pics", "ai", words("Finding a picture for each scene"), words("Reading your story"));
      if (!own.length) {
        const r = goOn(await storyPictures(id, text, style, say)); per = r.per;
        assets = r.pictures.map((p, i) => ({ uri: p.uri, width: 1080, height: 1920, type: "image", fileName: `scene-${i + 1}.jpg`, mimeType: "image/jpeg", assetId: null }) as ImagePicker.ImagePickerAsset);
      }
      tasks.done("pics");
      // 2. the narration (and the song under it)
      tasks.start("voice", "music", words("Recording the narration"), voiceRow?.label ?? "");
      const nar = goOn(await storyNarration(id, text, voice, song, say));
      tasks.done("voice");
      // 3. the Reel: the narration is its sound, the scenes lay the pictures on it, the words are its captions
      tasks.start("build", "clips", words("Building the scenes, captions in"));
      await engine.newReel();
      await engine.song(nar.uri, words("Your story"));
      await engine.choose({ length: Math.max(5, Math.ceil(nar.dur)) });
      await engine.part(0);
      await engine.story({ scenes: nar.scenes, words: nar.words, dur: nar.dur, per, captions: caps });
      const clips = await keepPickedAssets(id, assets);
      const names = clips.map((c, i) => `${i + 1}-${c.name}`);
      await engine.clips(clips.map((c, i) => ({ uri: c.uri, name: names[i] })));
      const copies = new Map((await engine.copies()).map((c) => [c.name, c]));
      const sources = names.map((n, i) => { const c = clips[i], copy = copies.get(n); return copy ? { ...c, uri: `file://${copy.path}`, ...(copy.photo ? { kind: "video" as const, duration: copy.photo, sourceDuration: copy.photo, end: copy.photo } : {}) } : c; });
      const shots = shotsOf(goOn(await engine.ready(id)).state.edit, sources);
      if (!shots.length) throw new Error(words("Your story couldn't be made this time."));
      const capLines = caps ? await engine.caps() : [];
      tasks.done("build");
      goOn(0);
      const audioUri = await keepPickedFile(id, nar.uri, "story.wav");
      const when = new Date().toISOString();
      await saveProject({ id, title: words("Story Maker"), kind: "story", clips: shots, audioUri, audioName: words("Your story"), overlays: [], studio: true, status: "draft", createdAt: when, updatedAt: when,
        settings: { start: 0, length: Math.ceil(nar.dur), ...(capLines.length ? { caps: capLines } : {}) } });
      await queryClient.invalidateQueries({ queryKey: ["drafts"] });
      void AsyncStorage.removeItem(TEXT_KEY);
      notifyAway(words("Your Reel is ready"), words("Open Shubix to see it"), "/");
      router.push({ pathname: "/editor", params: { id, made: "1" } });
    } catch (e) {
      if (run.current !== mine) return;   // stopped: said nothing more
      for (const k of ["pics", "voice", "build"]) tasks.clear(k);
      const msg = errorMessage(e);
      setError(msg); tell(`${words(STORY_POPUPS.failed)} ${msg}`, "danger");
    } finally {
      if (run.current === mine) { making.current = false; keepAwake(false); setMakingOn(false); tasks.mode(""); }
    }
  }

  // Android back while the story is made: Stop making your story? first (the Making page's ✕)
  useEffect(() => { if (Platform.OS === "web" || !makingOn) return; const h = BackHandler.addEventListener("hardwareBackPress", () => { void stopStory(); return true; }); return () => h.remove(); });

  // ---------------- screens
  const back = () => { if (view === "look") setView("write"); else if (view === "write") setView("start"); else router.back(); };
  const row = (icon: string, [t, s]: readonly [string, string], right: React.ReactNode, o: { credits?: boolean; optional?: boolean; first?: boolean } = {}) => (
    <View className={`flex-row items-center gap-2.5 py-2.5 ${o.first ? "" : "border-t border-foreground/10"}`}>
      <View className="h-8 w-8 items-center justify-center rounded-[10px] bg-accent/15"><Text className="text-[14px] font-extrabold text-accent">{icon}</Text></View>
      <View className="min-w-0 flex-1">
        <Text className="text-[13px] font-bold text-foreground">{words(t)}{o.optional ? <Text className="font-medium text-muted">{" "}{words("optional")}</Text> : null}{o.credits ? <Text className="text-[10px] font-extrabold text-[#B9A6FF]">{"  "}{words("Credits")}</Text> : null}</Text>
        <Text numberOfLines={1} className="text-[11px] text-muted">{s}</Text>
      </View>
      {right}
    </View>
  );
  const pill = (label: string, press: () => void) => (
    <Pressable onPress={press} accessibilityRole="button" className="rounded-full border border-foreground/15 px-3 py-1.5"><Text className="text-[12px] font-bold text-accent">{words(label)}</Text></Pressable>
  );

  const start = (
    <View className="items-center gap-4 pt-2">
      <StartHero sides={[<HeroScene key="l" glow="#ffb36b" />, <HeroScene key="r" glow="#2fd6f0" />]} center={
        <>
          <HeroScene glow="#ff4f9a" />
          <View style={{ position: "absolute", left: 6, right: 6, bottom: "20%", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 3 }}>
            {["THE", "THIRSTY", "CROW"].map((w) => <Text key={w} style={{ fontSize: 13, fontWeight: "900", color: w === "THIRSTY" ? "#0a0910" : "#fff", backgroundColor: w === "THIRSTY" ? GOLD : "transparent", paddingHorizontal: w === "THIRSTY" ? 4 : 0, borderRadius: 4 }}>{w}</Text>)}
          </View>
        </>
      } />
      <Text className="-mb-2 text-[11px] font-extrabold uppercase tracking-[2.2px] text-accent">{words(STORY_START.title)}</Text>
      <Text className="text-center font-display text-[30px] font-extrabold leading-[33px] text-foreground">{words(STORY_START.h1)}{"\n"}<Text className="text-accent">{words(STORY_START.h1b)}</Text></Text>
      <View className="gap-2 self-stretch px-4">
        {STORY_START.checks.map((c) => (
          <View key={c} className="flex-row items-center gap-2.5"><View className="h-5 w-5 items-center justify-center rounded-full bg-[#2ee6b0]"><Icon name="check" size={11} stroke={3.4} color="#0a0910" /></View><Text className="flex-1 text-[14px] text-foreground">{words(c)}</Text></View>
        ))}
      </View>
    </View>
  );

  const write = (
    <View className="gap-2.5 pt-1">
      <View className="flex-row items-center"><Text className="flex-1 text-[15px] font-extrabold text-foreground">{words("Your story")}</Text>
        <View className="rounded-lg bg-accent/15 px-2.5 py-1"><Text className="text-[11.5px] font-extrabold text-accent">{scenes === 1 ? words("1 scene") : words("{n} scenes", { n: scenes })}</Text></View></View>
      <TextInput value={text} onChangeText={(v) => setText(v.slice(0, STORY_MAX_LETTERS))} multiline maxLength={STORY_MAX_LETTERS} accessibilityLabel={words("Your story")}
        placeholder={words("Write your story… Each sentence becomes a scene: a picture, the narration and the captions.")} placeholderTextColor={look.muted}
        className="min-h-[230px] rounded-2xl border border-foreground/15 bg-surface px-3.5 py-3 text-[14px] leading-[21px] text-foreground" style={{ textAlignVertical: "top" }} />
      <View className="flex-row flex-wrap items-center gap-1.5"><Text className="text-[12px] text-muted">{words("Try one:")}</Text>
        {STORY_EXAMPLES.map(([n, t]) => <Pressable key={n} onPress={() => setText(t)} accessibilityRole="button" className="rounded-[10px] border border-foreground/15 px-3 py-1.5"><Text className="text-[12px] font-bold text-foreground">{words(n)}</Text></Pressable>)}</View>
      {sentences.length > STORY_MAX_SCENES
        ? <Text className="rounded-xl bg-[#FFC48A]/15 px-3 py-2 text-[12px] font-bold text-[#FFC48A]">{words(STORY_POPUPS.tooLong(sentences.length, scenes))}</Text>
        : <Text className="text-[11.5px] text-muted">{words("Up to {n} scenes ({m} letters). Short sentences make lively Reels.", { n: STORY_MAX_SCENES, m: STORY_MAX_LETTERS })}</Text>}
    </View>
  );

  const lookCard = (k: "pictures" | "text") => {
    const on = k === "pictures";
    return (
      <Pressable key={k} onPress={() => { if (k === "text") tell(words("Text & shapes is on the website for now. Pictures work here.")); }} accessibilityRole="radio" accessibilityState={{ checked: on }}
        className={`flex-1 gap-1 rounded-[14px] border-[1.5px] p-2 ${on ? "border-accent bg-accent/10" : "border-foreground/15 opacity-60"}`}>
        <View style={{ height: 64, borderRadius: 10, overflow: "hidden" }}>{k === "pictures" ? <Scene i={2} /> : (
          <LinearGradient colors={["#3b2470", "#10394d"]} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "900", fontSize: 18 }}>BIG</Text></LinearGradient>)}</View>
        <Text className="text-[12.5px] font-bold text-foreground">{words(STORY_LOOKS[k][0])}</Text>
        <Text className="text-[10.5px] leading-[14px] text-muted">{words(k === "text" ? "On the website for now" : STORY_LOOKS[k][1])}</Text>
      </Pressable>
    );
  };
  const styleGrid = (
    <View className="flex-row flex-wrap gap-1.5 pb-2.5" accessibilityRole="radiogroup">
      {STORY_STYLES.map((s, i) => {
        const can = styles.some((x) => x.id === s.id), onIt = style === s.id;
        return (
          <Pressable key={s.id} disabled={own.length > 0} accessibilityRole="radio" accessibilityState={{ checked: onIt }} style={{ width: "23.5%" }}
            onPress={() => { if (can) { setStyle(s.id); return; } const p = STORY_POPUPS.locked(s.name); void askAction({ title: words(p.title), body: words(p.body), list: [], ok: words(p.ok), cancel: words(p.cancel) }).then((v) => { if (v === 0) router.push("/credits"); }); }}
            className={`items-center gap-1 ${can ? "" : "opacity-55"}`}>
            <View style={{ width: "100%", aspectRatio: 1, borderRadius: 10, overflow: "hidden", borderWidth: 1.5, borderColor: onIt ? GOLD : "transparent" }}>
              <Scene i={i} />
              {!s.free && <View style={{ position: "absolute", right: 4, top: 4, backgroundColor: GOLD, borderRadius: 5, paddingHorizontal: 4 }}><Text style={{ fontSize: 9, fontWeight: "800", color: "#0a0910" }}>{can ? "AI" : "Pro"}</Text></View>}
            </View>
            <Text numberOfLines={1} className="text-[10.5px] font-bold text-foreground">{words(s.name)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  const costLine = storyCostLine(cost, scenes);
  const lookView = (
    <View className="gap-3 pt-1">
      {error ? <Text className="rounded-xl bg-[#FFC48A]/15 px-3 py-2 text-[12px] font-bold text-[#FFC48A]">{words(STORY_POPUPS.failed)} {error}</Text> : null}
      <View className="rounded-2xl border border-foreground/10 bg-surface px-3.5">
        <View className="flex-row items-baseline gap-2 pt-2.5 pb-2"><Text className="flex-1 text-[15px] font-extrabold text-foreground">{words("How it looks")}</Text><Text className="text-[11px] text-muted">{words("Change any of it later")}</Text></View>
        <View className="flex-row gap-2 pb-2.5">{lookCard("pictures")}{lookCard("text")}</View>
        {row("▦", [STORY_OPTIONS.style[0], words(STORY_OPTIONS.style[1])], null, { credits: aiStyle && !own.length })}
        {styleGrid}
        {row("🎙", [STORY_OPTIONS.narrator[0], voiceRow ? `${voiceRow.label} · ${words(voiceGroup(voiceRow))}` : !signedIn ? words("Sign in to choose a voice") : voices ? words("No voices right now") : words("Loading the voices…")],
          pill("Change", () => { if (voices?.length) setVoiceSheet(true); }), { credits: true })}
        {row("Aa", [STORY_OPTIONS.captions[0], words(STORY_OPTIONS.captions[1])], <Switch value={caps} onValueChange={setCaps} trackColor={{ true: look.accent }} />)}
        {row("▶", [STORY_OPTIONS.clips[0], own.length ? words("{n} files", { n: own.length }) : words(STORY_OPTIONS.clips[1])],
          own.length ? pill("Remove", () => setOwn([])) : pill("+ Add", () => void pickInOrder({ kind: "both", limit: 30 }).then((g) => { if (g?.length) setOwn(g); })), { optional: true })}
        {row("♪", [STORY_OPTIONS.song[0], song ? song.name : words(STORY_OPTIONS.song[1])],
          song ? pill("Remove", () => setSong(null)) : pill("+ Add", () => void pickSong().then((s) => { if (s) setSong(s); })), { optional: true })}
      </View>
      {costLine ? <Text className="text-[11.5px] text-muted">{words(costLine)}</Text> : null}
    </View>
  );

  const groups = [...new Set((voices ?? []).map(voiceGroup))], shownGroup = group && groups.includes(group) ? group : voiceRow ? voiceGroup(voiceRow) : groups[0] ?? "";
  const sheet = (
    <Modal visible={voiceSheet} transparent animationType="slide" onRequestClose={() => setVoiceSheet(false)}>
      <Pressable className="flex-1 justify-end bg-black/60" onPress={() => setVoiceSheet(false)} accessibilityLabel={words("Close")}>
        <Pressable onPress={() => undefined} className="max-h-[80%] gap-2.5 rounded-t-[26px] border-t border-accent/30 bg-surface px-4 pt-3" style={{ paddingBottom: Math.max(18, insets.bottom + 8) }}>
          <View className="mb-1 h-1 w-10 self-center rounded-full bg-foreground/20" />
          <Text className="text-[18px] font-extrabold text-foreground">{words("Narrator")}</Text>
          <Text className="text-[13px] text-muted">{words("Indian voices speak Hindi, Marathi and English well; the others speak any language.")}</Text>
          {groups.length > 1 && <View className="flex-row gap-1.5">{groups.map((g) => <Pressable key={g} onPress={() => setGroup(g)} className={`rounded-[10px] border px-3 py-1.5 ${g === shownGroup ? "border-accent bg-accent/15" : "border-foreground/15"}`}><Text className={`text-[12px] font-bold ${g === shownGroup ? "text-accent" : "text-foreground"}`}>{words(g)}</Text></Pressable>)}</View>}
          <ScrollView style={{ maxHeight: 320 }}>
            {(voices ?? []).filter((v) => voiceGroup(v) === shownGroup).map((v) => (
              <Pressable key={v.key} onPress={() => setVoice(v.key)} accessibilityRole="radio" accessibilityState={{ checked: v.key === voice }} className={`flex-row items-center gap-2.5 rounded-[11px] px-2.5 py-2 ${v.key === voice ? "bg-accent/15" : ""}`}>
                <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: v.key === voice ? 5 : 1.5, borderColor: v.key === voice ? GOLD : "rgba(255,255,255,.35)" }} />
                <View><Text className="text-[13px] font-bold text-foreground">{v.label}</Text>{v.gender ? <Text className="text-[11px] text-muted">{words(v.gender === "female" ? "Female" : v.gender === "male" ? "Male" : v.gender)}</Text> : null}</View>
              </Pressable>))}
          </ScrollView>
          <Button full title={words("Use this voice")} onPress={() => setVoiceSheet(false)} />
        </Pressable>
      </Pressable>
    </Modal>
  );

  const at = { start: 1, write: 1, look: 2 }[view];
  const title = words(view === "start" ? STORY_START.title : view === "write" ? STORY_STEP_NAMES[0] : STORY_STEP_NAMES[1]);
  const bottom = view === "start" ? { t: words(STORY_START.button), on: true, press: () => setView("write"), under: words(STORY_START.under) }
    : view === "write" ? { t: words(canNext ? "Next: look and voice" : "Write a few sentences first"), on: canNext, press: () => setView("look"), under: "" }
    : { t: words("✦ Make the story Reel"), on: true, press: () => void make(), under: `${words("{n} scenes", { n: scenes })}${cost.total ? ` · ${cost.total} ${words("credits")}` : ""}${balance !== null && cost.total ? ` · ${words("you have {n}", { n: balance })}` : ""}` };
  if (makingOn) return <View className="flex-1 bg-background" onLayout={() => markShown(pathNow)}><MakingScreen onCancel={() => void stopStory()} words={words} /></View>;
  return (
    <View className="flex-1 bg-background" onLayout={() => markShown(pathNow)}>
      <FlowHead title={title} at={view === "start" ? 0 : at} onBack={back} />
      <KeyboardScroll className="flex-1" contentContainerClassName="px-4 pb-6 pt-2" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        {view === "start" ? start : view === "write" ? write : lookView}
      </KeyboardScroll>
      <View className="gap-1.5 px-4 pt-2" style={{ paddingBottom: Math.max(12, insets.bottom + 4) }}>
        <Button full size="xl" title={bottom.t} disabled={!bottom.on} onPress={bottom.press} />
        {bottom.under ? <Text className="text-center text-[11.5px] text-muted">{bottom.under}</Text> : null}
      </View>
      {sheet}
    </View>
  );
}
