import { memo, useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, Image, Linking, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Text } from "@mobile/ui-mobile";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import type { ImagePickerAsset } from "expo-image-picker";
import * as MediaLibrary from "expo-media-library/legacy";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStudioText } from "@mobile/hooks";
import { Button, Icon, ThemeLayer } from "@mobile/ui-mobile";
import { songLength } from "../../lib/songs";
import { Thumb } from "./CreateFlow";

/** Shubix's own gallery, as WhatsApp's: the phone's videos (or photos) newest first, its albums along the top (Camera,
 * WhatsApp, Downloads, Screenshots… every folder on the phone and the SD card); each tap numbers a clip (1, 2, 3…, a
 * second tap takes it out) and the clips come back in exactly that order ("In my order"). "Files" opens the phone's file
 * picker for anything else (Drive, other apps). In a browser: that file picker.
 * The phone's permission is asked the proper way: first Shubix says why (its own screen), then Android's own question;
 * when it was refused for good, the same screen opens the phone's Settings, and "Files" always works without it. */
type Want = { kind: "video" | "image" | "both"; limit: number };
type Asset = ImagePickerAsset;
type Album = { id: string; title: string; count: number };
let show: ((w: Want, done: (a: Asset[] | null) => void) => void) | null = null;

const TYPES = { video: [MediaLibrary.MediaType.video], image: [MediaLibrary.MediaType.photo], both: [MediaLibrary.MediaType.video, MediaLibrary.MediaType.photo] };
const GAP = 3, PAGE = 90;
// the phone's file picker: every place it keeps files
const filePick = async ({ kind, limit }: Want): Promise<Asset[] | null> => {
  const r = await DocumentPicker.getDocumentAsync({ type: kind === "both" ? ["video/*", "image/*"] : [`${kind}/*`], multiple: limit > 1, copyToCacheDirectory: true });
  if (r.canceled || !r.assets.length) return null;
  return Promise.all(r.assets.slice(0, limit).map(async (f) => {
    const image = !!f.mimeType?.startsWith("image/");
    return { uri: f.uri, fileName: f.name, fileSize: f.size, mimeType: f.mimeType, width: 0, height: 0, type: image ? "image" : "video", duration: image ? null : (await songLength(f.uri)) * 1000 || null };
  }));
};

/** Android's photo picker: the phone's photos and videos and, where it is set up, Google Photos' own; no permission */
const photosPick = async ({ kind, limit }: Want): Promise<Asset[] | null> => {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: kind === "both" ? ["videos", "images"] : kind === "image" ? ["images"] : ["videos"], allowsMultipleSelection: limit > 1, selectionLimit: limit, orderedSelection: true, quality: 1 });
  return r.canceled || !r.assets.length ? null : r.assets.slice(0, limit);
};

/** The clips chosen, in the order tapped (null: closed without choosing). */
export async function pickInOrder(want: Want): Promise<Asset[] | null> {
  if (Platform.OS === "web" || !show) return filePick(want);
  return new Promise((resolve) => show!(want, resolve));
}

// a gallery item as the picker gives one (the file's own address: iOS keeps ph:// ids, the file is asked for)
async function asAsset(a: MediaLibrary.Asset): Promise<Asset> {
  const uri = Platform.OS === "ios" ? (await MediaLibrary.getAssetInfoAsync(a)).localUri ?? a.uri : a.uri;
  return { uri, assetId: a.id, fileName: a.filename, width: a.width, height: a.height, type: a.mediaType === "photo" ? "image" : "video", duration: a.mediaType === "video" ? a.duration * 1000 : null };
}
/** What the phone allows: "ok" (all or some of the gallery), "ask" (Android may still ask), "settings" (only in Settings). */
type Access = "ok" | "ask" | "settings" | "checking";
const accessOf = (p: MediaLibrary.PermissionResponse | null): Access => (p?.granted || p?.accessPrivileges === "limited" ? "ok" : p?.canAskAgain === false ? "settings" : "ask");
const permission = () => MediaLibrary.getPermissionsAsync(false, ["photo", "video"]).catch(() => null);
const clock = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`; };  // rounded first: 179.6 s is 3:00, not 2:60

/** One square. Android draws a video's picture from the phone's own thumbnail (fast, small, cached, as WhatsApp does);
 * redrawn only when its number changes, so scrolling stays smooth. */
const Cell = memo(function Cell({ item, n, size, onTap }: { item: MediaLibrary.Asset; n: number; size: number; onTap: (a: MediaLibrary.Asset) => void }) {
  const video = item.mediaType === "video";
  return (
    <Pressable onPress={() => onTap(item)} accessibilityRole="checkbox" accessibilityState={{ checked: n > 0 }} style={{ width: size, height: size }} className="overflow-hidden bg-surface-2">
      {Platform.OS === "android" || !video ? <Image source={{ uri: item.uri, width: size, height: size }} resizeMethod="resize" resizeMode="cover" fadeDuration={0} className="h-full w-full" /> : <Thumb uri={item.uri} kind="video" />}
      {video && <View className="absolute bottom-1 right-1 rounded-full bg-black/65 px-1.5 py-0.5"><Text className="text-[10.5px] font-semibold text-white">{clock(item.duration)}</Text></View>}
      {n > 0 && <View className="absolute inset-0 border-[3px] border-accent bg-accent/15" />}
      <View className={`absolute right-1.5 top-1.5 h-6 min-w-6 items-center justify-center rounded-full px-1 ${n ? "bg-accent" : "border-[1.5px] border-white/90 bg-black/25"}`}>
        {n > 0 && <Text className="text-[12px] font-bold text-background">{n}</Text>}
      </View>
    </Pressable>
  );
});

const Chip = ({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) => (
  <Pressable onPress={onPress} className={`h-9 justify-center rounded-full border px-3.5 ${on ? "border-accent bg-accent" : "border-border bg-surface"}`}>
    <Text numberOfLines={1} className={`text-[12.5px] font-semibold ${on ? "text-background" : "text-foreground"}`}>{label}</Text>
  </Pressable>
);

export function GalleryHost() {
  const words = useStudioText(), insets = useSafeAreaInsets(), { width } = useWindowDimensions();
  const [want, setWant] = useState<Want | null>(null), [done, setDone] = useState<((a: Asset[] | null) => void) | null>(null);
  const [items, setItems] = useState<MediaLibrary.Asset[]>([]), [more, setMore] = useState(true), [albums, setAlbums] = useState<Album[]>([]), [album, setAlbum] = useState<string | undefined>();
  const [picked, setPicked] = useState<MediaLibrary.Asset[]>([]), [limited, setLimited] = useState(false), [busy, setBusy] = useState(false);
  const [access, setAccess] = useState<Access>("checking");
  const page = useRef({ after: undefined as string | undefined, loading: false, gen: 0 });
  useEffect(() => { show = (w, d) => { setWant(w); setDone(() => d); setPicked([]); setAlbum(undefined); }; return () => { show = null; }; }, []);

  // one page at a time (a second call while one loads is dropped: no doubled squares, no jumping)
  async function load(reset = false) {
    const pg = page.current;
    if (!want || (!reset && (!more || pg.loading))) return;
    const gen = reset ? ++pg.gen : pg.gen;
    pg.loading = true;
    try {
      const r = await MediaLibrary.getAssetsAsync({ first: PAGE, after: reset ? undefined : pg.after, album, mediaType: TYPES[want.kind], sortBy: [[MediaLibrary.SortBy.creationTime, false]] });
      if (gen !== pg.gen) return;
      pg.after = r.endCursor; setMore(r.hasNextPage); setItems((old) => (reset ? r.assets : [...old, ...r.assets]));
    } finally { if (gen === pg.gen) pg.loading = false; }
  }
  // on opening, and on coming back from the phone's Settings: what the phone allows now
  useEffect(() => {
    if (!want) return;
    // not allowed yet but Android may still ask: ask at once with Android's own prompt (no screen of ours first, owner
    // 2026-12-15: "why does another screen come for permission on Add videos"); ours shows only if it was refused
    setAccess("checking");
    void permission().then(async (p) => {
      const now = accessOf(p);
      if (now !== "ask") return setAccess(now);
      setAccess(accessOf(await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"]).catch(() => null)));
    });
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") void permission().then((p) => setAccess((a) => (a === "ok" ? a : accessOf(p)))); });
    return () => sub.remove();
  }, [want]);
  async function allow() {
    if (access === "settings") return void Linking.openSettings().catch(() => {});
    const p = await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"]).catch(() => null);
    setAccess(accessOf(p));
  }
  useEffect(() => {
    if (!want || access !== "ok") return;
    setItems([]); setMore(true); void load(true);
  }, [want, album, access]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!want || access !== "ok") return;
    void MediaLibrary.getPermissionsAsync(false, ["photo", "video"]).then((p) => setLimited(p.accessPrivileges === "limited"));
    // the phone's folders with something in them, the biggest first
    void MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true }).then((list) => setAlbums(list.filter((a) => a.assetCount > 0).sort((a, b) => b.assetCount - a.assetCount).map((a) => ({ id: a.id, title: a.title, count: a.assetCount })))).catch(() => setAlbums([]));
  }, [want, access]);

  const close = (out: Asset[] | null) => { done?.(out); setWant(null); setDone(null); setItems([]); };
  const limit = want?.limit ?? 30;
  const tap = useCallback((a: MediaLibrary.Asset) => setPicked((p) => (p.some((x) => x.id === a.id) ? p.filter((x) => x.id !== a.id) : p.length < limit ? [...p, a] : p)), [limit]);
  async function finish() { setBusy(true); try { close(await Promise.all(picked.map(asAsset))); } finally { setBusy(false); } }
  async function files() { const w = want!, got = await filePick({ ...w, limit: w.limit - picked.length }).catch(() => null); if (got) close([...(await Promise.all(picked.map(asAsset))), ...got]); }
  async function photos() { const w = want!, got = await photosPick({ ...w, limit: w.limit - picked.length }).catch(() => null); if (got) close([...(await Promise.all(picked.map(asAsset))), ...got]); }
  const cell = (width - GAP * 2) / 3, row = cell + GAP;
  const title = want?.kind === "image" ? "Choose photos" : "Choose clips";

  return (
    <Modal visible={!!want} animationType="slide" onRequestClose={() => close(null)} statusBarTranslucent>
      <ThemeLayer className="flex-1 bg-background"><View className="flex-1" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
          <Pressable onPress={() => close(null)} hitSlop={8} accessibilityRole="button"><Text className="text-[14px] text-muted">{words("Cancel")}</Text></Pressable>
          <View className="flex-1 items-center">
            <Text className="text-[15px] font-semibold text-foreground">{words(title)}</Text>
            <Text className="text-[11.5px] text-muted">{picked.length ? words("{n} chosen · tap in the order they should play", { n: String(picked.length) }) : words("Tap them in the order they should play")}</Text>
          </View>
          <Button title={words("Add")} disabled={!picked.length} loading={busy} onPress={() => void finish()} />
        </View>
        {access !== "ok" ? (
          <View className="flex-1 items-center justify-center gap-4 px-8">
            {access !== "checking" && <>
              <View className="h-16 w-16 items-center justify-center rounded-full bg-accent/15"><Icon name="upload" size={28} color="accent" /></View>
              <Text className="text-center text-[18px] font-semibold text-foreground">{words(want?.kind === "image" ? "Let Shubix see your photos" : "Let Shubix see your videos")}</Text>
              <Text className="text-center text-[13.5px] leading-5 text-muted">{words(access === "settings"
                ? "Shubix needs your gallery to show your clips here. Open Settings → Permissions → Photos and videos, and choose Allow."
                : "Shubix shows your gallery here so you can tap clips in the order they should play. They stay on your phone until you make your Reel.")}</Text>
              <Button title={words(access === "settings" ? "Open Settings" : "Allow")} onPress={() => void allow()} className="self-center" />
              <Pressable onPress={() => void files()} hitSlop={8} accessibilityRole="button"><Text className="text-[13.5px] font-semibold text-accent">{words("Choose from Files instead")}</Text></Pressable>
            </>}
          </View>
        ) : <>
        {/* where the clips come from (owner 2026-12-15): this gallery, Google Photos (Android's photo picker), Drive and
            Files (Android's file picker: Drive, Downloads… in its side menu) */}
        <View className="flex-row gap-2 px-3 pt-2.5">
          {([["grid", "Gallery", null], ["image", "Google Photos", photos], ["layers", "Drive", files], ["upload", "Files", files]] as const).map(([icon, label, go]) => (
            <Pressable key={label} onPress={go ? () => void go() : undefined} accessibilityRole="button" accessibilityState={{ selected: !go }}
              className={`h-[54px] flex-1 items-center justify-center gap-1 rounded-[12px] border ${!go ? "border-accent bg-accent/15" : "border-border bg-surface active:bg-surface-2"}`}>
              <Icon name={icon} size={17} color={!go ? "accent" : "foreground"} />
              <Text numberOfLines={1} className={`text-[11px] font-bold ${!go ? "text-accent" : "text-foreground"}`}>{words(label)}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="h-[56px] flex-grow-0" contentContainerClassName="items-center gap-2 px-3">
          <Chip on={!album} label={words("All")} onPress={() => setAlbum(undefined)} />
          {albums.map((a) => <Chip key={a.id} on={album === a.id} label={`${a.title} · ${a.count}`} onPress={() => setAlbum(a.id)} />)}
        </ScrollView>
        {limited && (
          <Pressable onPress={() => void MediaLibrary.presentPermissionsPickerAsync().then(() => load(true))} className="flex-row items-center gap-2 bg-accent/10 px-4 py-2.5">
            <Icon name="bulb" size={15} color="accent" />
            <Text className="flex-1 text-[12px] text-foreground">{words("Shubix sees only some of your videos. Tap to choose more.")}</Text>
          </Pressable>
        )}
        <FlatList data={items} keyExtractor={(a) => a.id} numColumns={3} columnWrapperStyle={{ gap: GAP }} contentContainerStyle={{ gap: GAP }}
          getItemLayout={(_, i) => ({ length: row, offset: row * i, index: i })}
          onEndReached={() => void load()} onEndReachedThreshold={1.5} initialNumToRender={24} maxToRenderPerBatch={18} windowSize={11} removeClippedSubviews
          ListEmptyComponent={<Text className="p-8 text-center text-[13px] text-muted">{words(more ? "Loading…" : "Nothing here yet.")}</Text>}
          extraData={picked} renderItem={({ item }) => <Cell item={item} n={picked.findIndex((x) => x.id === item.id) + 1} size={cell} onTap={tap} />} />
        </>}
      </View></ThemeLayer>
    </Modal>
  );
}
