import { safeMessage } from "@mobile/utils";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { Image, Pressable, Switch, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { useText } from "@mobile/hooks";
import { Button, Card, Chip, EmptyState, Field, IconButton, Input, Page, ShubixLoader, SidePanel, confirmAction, tell, useColors } from "@mobile/ui-mobile";
import { mobileApi } from "../lib/api";
import { PlanGate } from "../components/templates/PlanGate";

/** My brands, the website's (FE/web-app/app/brands/page.tsx): the title and line, New brand, each brand a card with its
 * look (background, logo or initials, colours), Edit and Delete; a brand's details in a panel. Every text: Admin → CMS. */
type Colors = { primary: string; secondary: string; accent: string };
type Brand = { id: string; name: string; colors: Colors; logoUrl?: string | null; language: string; captionStyle: string; scriptTone: string;
  watermark: { enabled: boolean; position: string; opacity: number; scale: number }; [k: string]: unknown };
const CAPTION_STYLES = ["minimal", "bold", "karaoke", "highlight", "luxury"];
const POSITIONS = [["br", "brands.posBR"], ["bl", "brands.posBL"], ["tr", "brands.posTR"], ["tl", "brands.posTL"], ["center", "brands.posC"]] as const;
const LANGUAGES = [["en", "English"], ["hi", "Hindi"], ["mr", "Marathi"], ["hinglish", "Hinglish"]] as const;
// the colours a brand picks from (a phone has no colour picker): light, dark and Shubix's own
const SWATCHES = ["#FFFFFF", "#111111", "#D4B07A", "#EBC66E", "#FF4F9A", "#8B6CFF", "#2FD6F0", "#2EE6B0", "#FF9A3D", "#C57F75", "#8AA988", "#829CC2"];
const EMPTY = { name: "", colors: { primary: "#FFFFFF", secondary: "#111111", accent: "#D4B07A" }, captionFont: null, headingFont: null,
  watermark: { enabled: true, position: "br", opacity: 0.85, scale: 0.16 }, cta: "", language: "en", voiceProfileId: null, scriptTone: "",
  captionStyle: "minimal", style: "auto", visualStyle: null, pace: "balanced", trendId: null, musicStyle: "", exportPreset: "instagram_reel" };
type Edit = { id: string | null; data: Record<string, unknown> & typeof EMPTY; logoUrl: string | null };

export default function BrandsScreen() {
  return <PlanGate href="/brands"><Brands /></PlanGate>;
}

function Brands() {
  const text = useText(), qc = useQueryClient(), q = useQuery({ queryKey: ["native-brands"], queryFn: mobileApi.brands, retry: false });
  const [editing, setEditing] = useState<Edit | null>(null);
  const list = (q.data ?? []) as unknown as Brand[];
  const startNew = () => setEditing({ id: null, data: { ...EMPTY }, logoUrl: null });
  const remove = async (b: Brand) => {
    if (!(await confirmAction({ title: text("brands.deleteTitle", { name: b.name }), body: text("brands.deleteText"), ok: text("reels.delete"), danger: true }))) return;
    try { await mobileApi.deleteBrand(b.id); await qc.invalidateQueries({ queryKey: ["native-brands"] }); tell("Brand deleted", "success"); }
    catch (e) { tell(safeMessage(e instanceof Error ? e.message : "", text("reels.failed")), "danger"); }
  };
  return (
    <Page>
      <View className="gap-4">
        <View className="flex-row items-end justify-between gap-4">
          <View className="min-w-0 flex-1 gap-1.5">
            <Text accessibilityRole="header" className="font-display text-[30px] font-extrabold leading-[32px] tracking-[-0.9px] text-foreground">{text("nav.myBrands")}</Text>
            <Text className="text-[14px] leading-[21px] text-muted">{text("brands.sub")}</Text>
          </View>
          {list.length > 0 && <Button size="sm" icon="plus" title={text("brands.new")} onPress={startNew} />}
        </View>
        {q.isLoading ? <ShubixLoader size={64} /> : q.isError ? (
          <EmptyState icon="star" title={text("reels.failed")} action={<Button variant="secondary" title={text("common.retry")} onPress={() => void q.refetch()} />} />
        ) : !list.length ? (
          <EmptyState icon="star" title={text("brands.none")} hint={text("brands.sub")} action={<Button title={text("brands.create")} onPress={startNew} />} />
        ) : (
          <View className="gap-3">
            {list.map((b) => (
              <Card key={b.id} className="overflow-hidden p-0">
                <View className="h-28 items-center justify-center" style={{ backgroundColor: b.colors.secondary }}>
                  {b.logoUrl ? <Image source={{ uri: mobileApi.absoluteAsset(b.logoUrl) }} accessibilityLabel={`${b.name} logo`} style={{ height: 64, width: "60%" }} resizeMode="contain" />
                    : <Text className="font-display text-[28px] font-semibold" style={{ color: b.colors.primary }}>{b.name.slice(0, 2).toUpperCase()}</Text>}
                  <View accessibilityLabel={text("brands.colours")} className="absolute bottom-2 right-2 flex-row gap-1 rounded-full bg-black/35 p-1">
                    {Object.values(b.colors).map((c, i) => <View key={i} className="h-3.5 w-3.5 rounded-full border border-white/40" style={{ backgroundColor: c }} />)}
                  </View>
                </View>
                <View className="gap-1 p-3.5">
                  <Text numberOfLines={1} className="text-[14.5px] font-bold text-foreground">{b.name}</Text>
                  <Text numberOfLines={1} className="text-[12px] text-muted">{LANGUAGES.find(([id]) => id === b.language)?.[1]} · {text("brands.captions", { style: b.captionStyle })}</Text>
                </View>
                <View className="flex-row items-center gap-1 border-t border-border px-2 py-1.5">
                  <Button size="sm" variant="ghost" icon="pen" title={text("brands.edit")} onPress={() => setEditing({ id: b.id, data: { ...EMPTY, ...b } as Edit["data"], logoUrl: b.logoUrl ?? null })} />
                  <View className="flex-1" />
                  <IconButton icon="trash" look="plain" label={`${text("reels.delete")} ${b.name}`} onPress={() => void remove(b)} />
                </View>
              </Card>
            ))}
          </View>
        )}
      </View>
      <SidePanel open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? text("brands.details") : text("brands.newTitle")} where={text("nav.myBrands")} closeLabel={text("common.close")}>
        {editing && <BrandForm editing={editing} setEditing={setEditing} onSaved={() => { setEditing(null); void qc.invalidateQueries({ queryKey: ["native-brands"] }); }} />}
      </SidePanel>
    </Page>
  );
}

function BrandForm({ editing, setEditing, onSaved }: { editing: Edit; setEditing: (f: (e: Edit | null) => Edit | null) => void; onSaved: () => void }) {
  const text = useText(), look = useColors(), [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<ImagePicker.ImagePickerAsset | null>(null), [colorKey, setColorKey] = useState<keyof Colors | null>(null);
  const d = editing.data;
  const set = (k: string, v: unknown) => setEditing((e) => e && { ...e, data: { ...e.data, [k]: v } });
  const pickLogo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (!r.canceled && r.assets[0]) setLogo(r.assets[0]);
  };
  const save = async () => {
    setBusy(true);
    try {
      const b = editing.id ? await mobileApi.updateBrand(editing.id, d) : await mobileApi.createBrand(d);
      if (logo) await mobileApi.uploadLogo(String(b.id ?? editing.id), logo);
      tell("Brand saved", "success"); onSaved();
    } catch (e) { tell(safeMessage(e instanceof Error ? e.message : "", text("reels.failed")), "danger"); }
    finally { setBusy(false); }
  };
  const colors: [keyof Colors, string][] = [["primary", text("brands.main")], ["secondary", text("brands.background")], ["accent", text("brands.accent")]];
  return (
    <View className="gap-3.5">
      <Field label={text("brands.name")}><Input maxLength={80} value={d.name} onChangeText={(v) => set("name", v)} placeholder={text("brands.namePlaceholder")} /></Field>
      <View className="gap-2">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="text-[12px] font-semibold text-muted">{text("brands.coloursLabel")}</Text>
          <View className="flex-row gap-1.5">
            {colors.map(([k, label]) => (
              <Pressable key={k} onPress={() => setColorKey(colorKey === k ? null : k)} accessibilityRole="button" accessibilityLabel={label}
                className="h-[26px] w-[26px] rounded-full border-2" style={{ backgroundColor: d.colors[k], borderColor: colorKey === k ? look.accent : look.surface }} />
            ))}
          </View>
        </View>
        {colorKey && (
          <View className="flex-row flex-wrap gap-2">
            {SWATCHES.map((c) => <Pressable key={c} onPress={() => set("colors", { ...d.colors, [colorKey]: c })} accessibilityLabel={c} className="h-8 w-8 rounded-full border" style={{ backgroundColor: c, borderColor: d.colors[colorKey] === c ? look.accent : look.foreground + "29" }} />)}
          </View>
        )}
      </View>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-[12px] font-semibold text-muted">{text("brands.logo")}</Text>
        <View className="flex-row items-center gap-3">
          {logo || editing.logoUrl ? <Text className="text-[11px] text-success">{text("brands.logoAdded")}</Text> : null}
          <Button size="sm" variant="secondary" title={editing.logoUrl || logo ? text("brands.changeLogo") : text("brands.chooseLogo")} onPress={() => void pickLogo()} />
        </View>
      </View>
      <Field label={text("brands.position")}>
        <View className="flex-row flex-wrap gap-2">{POSITIONS.map(([v, k]) => <Chip key={v} on={d.watermark.position === v} onPress={() => set("watermark", { ...d.watermark, position: v })} label={text(k)} />)}</View>
      </Field>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-[13.5px] font-semibold text-foreground">{text("brands.showLogo")}</Text>
        <Switch value={d.watermark.enabled} onValueChange={(v) => set("watermark", { ...d.watermark, enabled: v })} trackColor={{ true: look.accent }} />
      </View>
      <Text className="mt-1 text-[17px] font-bold text-foreground">{text("brands.defaults")}</Text>
      <Field label={text("brands.captionsLabel")}>
        <View className="flex-row flex-wrap gap-2">{CAPTION_STYLES.map((v) => <Chip key={v} on={d.captionStyle === v} onPress={() => set("captionStyle", v)} label={v[0].toUpperCase() + v.slice(1)} />)}</View>
      </Field>
      <Field label={text("brands.language")}>
        <View className="flex-row flex-wrap gap-2">{LANGUAGES.map(([v, l]) => <Chip key={v} on={d.language === v} onPress={() => set("language", v)} label={l} />)}</View>
      </Field>
      <Field label={text("brands.tone")}><Input maxLength={80} value={d.scriptTone} onChangeText={(v) => set("scriptTone", v)} placeholder={text("brands.tonePlaceholder")} /></Field>
      <View className="mt-1 flex-row gap-2.5">
        <View className="flex-1"><Button full variant="secondary" title={text("brands.cancel")} onPress={() => setEditing(() => null)} /></View>
        <View className="flex-1"><Button full loading={busy} disabled={!d.name.trim()} title={busy ? text("brands.saving") : text("brands.save")} onPress={() => void save()} /></View>
      </View>
    </View>
  );
}
