import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { VideoView, useVideoPlayer } from "expo-video";
import { useApi, useText } from "@mobile/hooks";
import { Button, ErrorBanner, Icon, Page, tell, useColors, ShubixLoader } from "@mobile/ui-mobile";
import { errorMessage } from "@mobile/api-client";
import { AdBanner } from "../components/molecules/AdBanner";
import { mobileApi, type Explore } from "../lib/api";
import { useList } from "../lib/data";
import { open } from "../lib/navigate";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Explore (the website's app/explore/page.tsx; the mockup "m-Explore"): today's challenge, Reels made with Shubix
 * (shared with their yes and approved) with likes and "Remix with my clips", your week, trending songs, tips, invite.
 * Only real data (BE/api server/explore.ts). */
export default function ExploreScreen() {
  const text = useText(), look = useColors();
  const q = useQuery({ queryKey: ["explore"], queryFn: mobileApi.explore, staleTime: 60_000 });
  if (q.isLoading) return <Page><ShubixLoader size={64} /></Page>;
  if (q.error || !q.data) return <Page><ErrorBanner message={errorMessage(q.error ?? new Error("Not available."))} /></Page>;
  const d = q.data;
  return (
    <Page>
      <View className="gap-6">
        <View className="gap-1.5">
          <Text className="font-display text-[30px] font-extrabold leading-[34px] tracking-[-0.6px] text-foreground">{text("explore.title")}</Text>
          <Text className="text-[15px] leading-[22px] text-muted">{text("explore.sub")}</Text>
        </View>
        {d.challenge && <Challenge c={d.challenge} />}
        <Feed feed={d.feed} />
        <Week week={d.week} />
        {d.songs.length > 0 && <Songs songs={d.songs} />}
        <Learn />
        <Invite />
      </View>
    </Page>
  );
}

/** the website's Invite: the gold-tinted card and its button */
function Invite() {
  const text = useText(), look = useColors();
  return (
    <View className="gap-3 overflow-hidden rounded-[20px] border border-accent/30 p-5">
      <Fill colors={[`${look.accent}2e`, look.surface]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={StyleSheet.absoluteFill} />
      <Text className="text-[15px] font-extrabold text-foreground">🎁 {text("explore.invite")}</Text>
      <Pressable onPress={() => open("/rewards")} accessibilityRole="button" className="h-10 flex-row items-center gap-2 self-start rounded-[14px] bg-accent px-5 active:opacity-80">
        <Text className="text-[13.5px] font-extrabold text-on-accent">{text("explore.inviteButton")}</Text><Icon name="send" size={14} color="onAccent" />
      </Pressable>
    </View>
  );
}

function left(endsAt: string | null, now: number) {
  if (!endsAt) return "";
  const l = Math.max(0, Date.parse(endsAt) - now), h = Math.floor(l / 3600_000), m = Math.floor(l / 60_000) % 60, s = Math.floor(l / 1000) % 60;
  return h >= 48 ? `${Math.floor(h / 24)}d ${h % 24}h` : [h, m, s].map((x) => String(x).padStart(2, "0")).join(":");
}

function Challenge({ c }: { c: NonNullable<Explore["challenge"]> }) {
  const text = useText(), [now, setNow] = useState(Date.now());
  useEffect(() => { if (!c.endsAt) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [c.endsAt]);
  const t = left(c.endsAt, now);
  const join = () => { void AsyncStorage.setItem("shubix.challenge", c.title).catch(() => undefined); open(`/create/music${/^[0-9a-f]{24}$/.test(c.song) ? `?song=${c.song}` : ""}`); };
  return (
    <View className="gap-2 overflow-hidden rounded-[24px] border border-accent/35 p-5">
      <Fill colors={["rgba(139,108,255,.32)", "rgba(255,79,154,.22)", "rgba(235,198,110,.12)"]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <Text className="text-[11px] font-extrabold uppercase tracking-[1.6px] text-accent">🔥 {text("explore.challengeTag")}{t ? ` · ${text("explore.endsIn", { t })}` : ""}</Text>
      <Text className="font-display text-[24px] leading-[28px] text-foreground">{c.title}</Text>
      {!!c.text && <Text className="text-[13.5px] leading-[20px] text-muted">{c.text}</Text>}
      <Button size="lg" icon="plus" title={text("explore.join")} onPress={join} className="mt-1 w-full" />
      {c.joined > 0 && <Text className="text-center text-[12.5px] font-semibold text-muted">{text("explore.joined", { n: c.joined })}</Text>}
    </View>
  );
}

function Week({ week }: { week: Explore["week"] }) {
  const text = useText(), letters = text("explore.days").split(",");
  return (
    <View className="gap-3 rounded-[20px] border border-foreground/10 bg-surface p-5">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="font-display text-[18px] font-extrabold text-foreground">{text("explore.week")}</Text>
        {week && week.streak > 0 && (
          <View className="overflow-hidden rounded-[10px] px-3 py-1">
            <Fill colors={["#ebc66e", "#ff4f9a"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <Text className="text-[12px] font-extrabold text-[#1a1206]">🔥 {text("explore.streak", { n: week.streak })}</Text>
          </View>
        )}
      </View>
      {week ? (
        <>
          <View className="flex-row justify-between">
            {week.days.map((on, i) => (
              <View key={i} className="items-center gap-1">
                <View className={`h-9 w-9 items-center justify-center overflow-hidden rounded-full ${on ? "" : "border border-foreground/10"}`}>
                  {on && <Fill colors={["#13b98a", "#7be36a"]} style={StyleSheet.absoluteFill} />}
                  {on && <Text className="text-[13px] font-extrabold text-white">✓</Text>}
                </View>
                <Text className="text-[11px] font-bold text-muted">{letters[i] ?? ""}</Text>
              </View>
            ))}
          </View>
          <Text className="text-[13px] text-muted">{text("explore.weekHint")}</Text>
        </>
      ) : <Text className="text-[13px] text-muted">{text("explore.weekSignIn")}</Text>}
    </View>
  );
}

function Feed({ feed }: { feed: Explore["feed"] }) {
  const text = useText(), width = useWindowDimensions().width, col = (width - 32 - 12) / 2;
  return (
    <View className="gap-3">
      <Text className="font-display text-[22px] font-extrabold text-foreground">{text("explore.feed")}</Text>
      {!feed.length ? (
        <View className="items-center gap-3 rounded-[20px] border border-foreground/10 bg-surface p-8">
          <View className="h-14 w-14 items-center justify-center overflow-hidden rounded-[18px]">
            <Fill colors={["#7a4dff", "#c13bff"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <Icon name="video" size={26} color="#fff" />
          </View>
          <Text className="text-center text-[14px] leading-[21px] text-muted">{text("explore.empty")}</Text>
          <Pressable onPress={() => open("/create/music")} accessibilityRole="button" className="h-11 flex-row items-center gap-2 rounded-[14px] bg-accent px-5 active:opacity-80">
            <Icon name="plus" size={16} color="onAccent" /><Text className="text-[14px] font-extrabold text-on-accent">{text("nav.newReel")}</Text>
          </Pressable>
        </View>
      ) : (
        <View className="flex-row flex-wrap gap-3">
          {feed.map((r, i) => (
            <View key={r.id} style={{ width: i > 0 && i % 8 === 0 ? width - 32 : col }} className="gap-3">
              {i > 0 && i % 8 === 0 && <AdBanner place="reels" />}
              <View style={{ width: col }}><FeedItem r={r} /></View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** one Reel: a still tile until tapped (one video player at a time keeps the phone light), then it plays */
function FeedItem({ r }: { r: Explore["feed"][number] }) {
  const text = useText(), { me } = useApi(), qc = useQueryClient();
  const [play, setPlay] = useState(false), [liked, setLiked] = useState(r.liked), [likes, setLikes] = useState(r.likes), [busy, setBusy] = useState(false);
  const like = async () => {
    if (me?.authEnabled && !me.user) { tell(text("explore.signInLike")); return; }
    if (busy) return; setBusy(true); const was = liked, n = likes; setLiked(!was); setLikes(n + (was ? -1 : 1));
    try { const x = await mobileApi.exploreLike(r.id); setLiked(x.liked); setLikes(x.likes); void qc.invalidateQueries({ queryKey: ["explore"] }); }
    catch (e) { setLiked(was); setLikes(n); tell(errorMessage(e), "danger"); }
    finally { setBusy(false); }
  };
  return (
    <View className="gap-2">
      <Pressable onPress={() => setPlay(!play)} accessibilityRole="button" accessibilityLabel={r.handle ? `@${r.handle}` : text("explore.feed")} className="aspect-[9/16] w-full overflow-hidden rounded-[18px] border border-foreground/10 bg-black">
        {play ? <Player url={mobileApi.absoluteAsset(r.url)} /> : (
          <>
            <Fill colors={["#2a1f4a", "#120d22"]} style={StyleSheet.absoluteFill} />
            <View className="absolute inset-0 items-center justify-center"><View className="h-12 w-12 items-center justify-center rounded-full border border-white/50 bg-black/30"><Icon name="play" size={20} color="#fff" /></View></View>
          </>
        )}
        <Fill pointerEvents="none" colors={["transparent", "rgba(0,0,0,.75)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 96 }} />
        {!!r.handle && <Text className="absolute bottom-2.5 left-2.5 text-[12.5px] font-bold text-white">@{r.handle}</Text>}
        <Pressable onPress={() => void like()} accessibilityRole="button" accessibilityState={{ selected: liked }} accessibilityLabel={text("explore.like")}
          className={`absolute bottom-2 right-2 h-8 flex-row items-center rounded-[10px] px-2.5 ${liked ? "bg-[#ff4f9a]" : "bg-black/45"}`}>
          <Text className="text-[12px] font-extrabold text-white">♥ {likes}</Text>
        </Pressable>
      </Pressable>
      <Pressable onPress={() => open(`/create/copy?ref=${encodeURIComponent(r.url)}`)} accessibilityRole="button"
        className="h-9 flex-row items-center justify-center gap-1.5 rounded-full border border-foreground/15 active:opacity-70">
        <Icon name="copy" size={14} color="foreground" /><Text className="text-[12.5px] font-bold text-foreground">{text("explore.remix")}</Text>
      </Pressable>
    </View>
  );
}

function Player({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => { p.loop = true; p.play(); });
  return <VideoView player={player} surfaceType="textureView" contentFit="cover" nativeControls={false} style={{ flex: 1 }} />;
}

function Songs({ songs }: { songs: Explore["songs"] }) {
  const text = useText();
  return (
    <View className="gap-2.5 rounded-[20px] border border-foreground/10 bg-surface p-5">
      <Text className="font-display text-[18px] font-extrabold text-foreground">{text("explore.songs")}</Text>
      {songs.map((s, i) => (
        <View key={s.id} className="flex-row items-center gap-3">
          <Text className="w-5 font-display text-[18px] text-accent">{i + 1}</Text>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-[14px] font-bold text-foreground">{s.name}{s.artist ? ` · ${s.artist}` : ""}</Text>
            <Text className="text-[12px] text-muted">{text("explore.songUses", { n: s.uses })}{s.bpm ? ` · ${s.bpm} BPM` : ""}</Text>
          </View>
          <Pressable onPress={() => open(`/create/music?song=${s.id}`)} accessibilityRole="button" className="h-8 justify-center rounded-[10px] border border-foreground/15 px-3 active:opacity-70">
            <Text className="text-[12px] font-bold text-foreground">{text("explore.useSong")}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function Learn() {
  const text = useText(), tips = useList("home.tips").filter((t) => t.title).slice(0, 4);
  if (!tips.length) return null;
  return (
    <View className="gap-2 rounded-[20px] border border-foreground/10 bg-surface p-5">
      <Text className="font-display text-[18px] font-extrabold text-foreground">{text("explore.learn")}</Text>
      {tips.map((t) => <Tip key={t.id} title={t.title} body={t.text} />)}
    </View>
  );
}

/** a tip shut until tapped (the website's <details>) */
function Tip({ title, body }: { title: string; body?: string }) {
  const [on, setOn] = useState(false);
  return (
    <Pressable onPress={() => setOn(!on)} accessibilityRole="button" accessibilityState={{ expanded: on }} className="gap-1.5 rounded-[14px] border border-foreground/10 px-3.5 py-2.5">
      <Text className="text-[13.5px] font-bold text-foreground">{on ? "▼" : "▶"} {title}</Text>
      {on && !!body && <Text className="text-[13px] leading-[20px] text-muted">{body}</Text>}
    </Pressable>
  );
}
