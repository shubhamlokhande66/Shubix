import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { VideoView, useVideoPlayer } from "expo-video";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useApi, useText } from "@mobile/hooks";
import { Icon, Page } from "@mobile/ui-mobile";
import { ExplorePage } from "@shubix/ui/pages";
import { AdBanner } from "../components/molecules/AdBanner";
import { AppHome } from "../lib/homeKit";
import { mobileApi } from "../lib/api";
import { useList } from "../lib/data";

/** Explore: the page is Shared/ui pages/explore.tsx, the website's. Here: the app's data, its video tile (a still until
 * tapped: one video player at a time keeps the phone light), the ad, and the joined challenge kept on the phone. */
export default function ExploreScreen() {
  const text = useText(), { me } = useApi(), qc = useQueryClient(), tips = useList("home.tips");
  const q = useQuery({ queryKey: ["explore"], queryFn: mobileApi.explore, staleTime: 60_000 });
  return (
    <Page>
      <AppHome>
        <ExplorePage
          say={text}
          data={q.data}
          failed={q.isError}
          tips={tips.map((t) => ({ id: t.id, title: t.title, text: t.text }))}
          Clip={Clip}
          Ad={Ad}
          remember={(title) => void AsyncStorage.setItem("shubix.challenge", title).catch(() => undefined)}
          canLike={!(me?.authEnabled && !me.user)}
          like={async (id) => { const x = await mobileApi.exploreLike(id); void qc.invalidateQueries({ queryKey: ["explore"] }); return x; }}
        />
      </AppHome>
    </Page>
  );
}

const Ad = () => <AdBanner place="reels" />;

function Clip({ url, label }: { url: string; label: string }) {
  const [play, setPlay] = useState(false);
  return (
    <Pressable onPress={() => setPlay(!play)} accessibilityRole="button" accessibilityLabel={label} style={StyleSheet.absoluteFill}>
      {play ? <Player url={mobileApi.absoluteAsset(url)} /> : (
        <>
          <Fill colors={["#2a1f4a", "#120d22"]} style={StyleSheet.absoluteFill} />
          <View className="absolute inset-0 items-center justify-center"><View className="h-12 w-12 items-center justify-center rounded-full border border-white/50 bg-black/30"><Icon name="play" size={20} color="#fff" /></View></View>
        </>
      )}
    </Pressable>
  );
}

function Player({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => { p.loop = true; p.play(); });
  return <VideoView player={player} surfaceType="textureView" contentFit="cover" nativeControls={false} style={{ flex: 1 }} />;
}
