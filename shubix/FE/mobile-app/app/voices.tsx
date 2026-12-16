import { safeMessage } from "@mobile/utils";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createAudioPlayer } from "expo-audio";
import { View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { useText } from "@mobile/hooks";
import { Badge, Button, Card, Chip, EmptyState, Field, Icon, IconButton, Input, Page, ShubixLoader, SidePanel, Slider, TextArea, confirmAction, tell } from "@mobile/ui-mobile";
import { mobileApi } from "../lib/api";
import { PlanGate } from "../components/templates/PlanGate";

/** Voice profiles, the website's (FE/web-app/components/organisms/VoiceProfiles.tsx): the title and line, New voice,
 * each profile a card (Play its sample, what it sounds like, Edit, Delete), the form in a panel. The voices by name
 * only: no engine or vendor. Every text: Admin → CMS. */
type Voice = { id: string; name: string; voice: string | null; language: string; speed: number; pitch: number; energy: string; emotion: string; pauseStyle: string; pronunciations?: Record<string, string> };
const EMPTY = { name: "", voice: null as string | null, language: "en", speed: 1, pitch: 0, energy: "medium", emotion: "friendly", pauseStyle: "natural", pronunciations: {} as Record<string, string> };
const LANGUAGES = [["en", "English"], ["hi", "Hindi"], ["mr", "Marathi"], ["hinglish", "Hinglish"]] as const;
const EMOTIONS = ["neutral", "friendly", "energetic", "calm", "serious"], ENERGIES = ["low", "medium", "high"], PAUSES = ["tight", "natural", "dramatic"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const voiceName = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, "").replace(/^Microsoft\s+/, "").replace(/\s+Desktop$/, "");
const toLines = (p: Record<string, string> = {}) => Object.entries(p).map(([k, v]) => `${k} = ${v}`).join("\n");
const fromLines = (t: string) => Object.fromEntries(t.split("\n").map((l) => l.split("=")).filter((p) => p.length >= 2 && p[0].trim() && p.slice(1).join("=").trim()).map((p) => [p[0].trim(), p.slice(1).join("=").trim()]));
type Edit = { id: string | null; data: typeof EMPTY; pron: string };

export default function VoicesScreen() {
  return <PlanGate href="/voices"><Voices /></PlanGate>;
}

function Voices() {
  const text = useText(), qc = useQueryClient();
  const system = useQuery({ queryKey: ["native-system-voices"], queryFn: mobileApi.systemVoices, retry: false });
  const q = useQuery({ queryKey: ["native-voices"], queryFn: mobileApi.voices, retry: false });
  const [editing, setEditing] = useState<Edit | null>(null), [previewing, setPreviewing] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const list = (q.data ?? []) as Voice[];
  const startNew = () => setEditing({ id: null, data: { ...EMPTY }, pron: "" });
  const [player] = useState(() => createAudioPlayer(null));
  useEffect(() => () => player.remove(), [player]);
  const preview = async (p: Voice) => {
    setPreviewing(p.id);
    try { const uri = await mobileApi.previewVoice(p.id); player.replace({ uri }); player.play(); }
    catch (e) { tell(safeMessage(e instanceof Error ? e.message : "", text("reels.failed")), "danger"); }
    finally { setPreviewing(null); }
  };
  const remove = async (p: Voice) => {
    if (!(await confirmAction({ title: text("voices.deleteTitle", { name: p.name }), body: "", ok: text("voices.delete"), danger: true }))) return;
    try { await mobileApi.deleteVoice(p.id); await qc.invalidateQueries({ queryKey: ["native-voices"] }); tell("Deleted", "success"); }
    catch (e) { tell(safeMessage(e instanceof Error ? e.message : "", text("reels.failed")), "danger"); }
  };
  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      const data = { ...editing.data, pronunciations: fromLines(editing.pron) };
      if (editing.id) await mobileApi.updateVoice(editing.id, data); else await mobileApi.createVoice(data);
      setEditing(null); await qc.invalidateQueries({ queryKey: ["native-voices"] }); tell("Voice profile saved", "success");
    } catch (e) { tell(safeMessage(e instanceof Error ? e.message : "", text("reels.failed")), "danger"); }
    finally { setBusy(false); }
  };
  const set = (k: keyof typeof EMPTY, v: unknown) => setEditing((e) => e && { ...e, data: { ...e.data, [k]: v } });
  const coverage = system.data?.languages;
  return (
    <Page>
      <View className="gap-4">
        <View className="flex-row items-end justify-between gap-4">
          <View className="min-w-0 flex-1 gap-1.5">
            <Text accessibilityRole="header" className="font-display text-[30px] font-extrabold leading-[32px] tracking-[-0.9px] text-foreground">{text("nav.voices")}</Text>
            <Text className="text-[14px] leading-[21px] text-muted">{text("voices.sub")}</Text>
          </View>
          {list.length > 0 && <Button size="sm" icon="plus" title={text("voices.new")} onPress={startNew} />}
        </View>
        {q.isLoading || system.isLoading ? <ShubixLoader size={64} label={text("voices.loading")} /> : q.isError ? (
          <EmptyState icon="mic" title={text("reels.failed")} action={<Button variant="secondary" title={text("common.retry")} onPress={() => void q.refetch()} />} />
        ) : !list.length ? (
          <EmptyState icon="mic" title={text("voices.none")} hint={text("voices.noneText")} action={<Button icon="plus" title={text("voices.new")} onPress={startNew} />} />
        ) : (
          <View className="gap-3">
            {list.map((p) => (
              <Card key={p.id} className="gap-3">
                <View className="flex-row items-center gap-3">
                  <View className="h-11 w-11 items-center justify-center overflow-hidden rounded-xl">
                    <Fill colors={["#13b98a", "#7be36a"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", inset: 0 }} />
                    <Icon name="mic" size={20} color="#fff" />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className="text-[14.5px] font-bold text-foreground">{p.name}</Text>
                    <Text className="text-[12px] text-muted">{LANGUAGES.find(([id]) => id === p.language)?.[1]}</Text>
                  </View>
                  <Button size="sm" variant="secondary" icon={previewing === p.id ? undefined : "play"} loading={previewing === p.id} title="Play" onPress={() => void preview(p)} />
                </View>
                <View className="flex-row flex-wrap gap-1.5">
                  <Badge tone="brand">{cap(p.emotion)}</Badge>
                  <Badge>{text("voices.speed", { n: p.speed.toFixed(2) })}</Badge>
                  <Badge>{`${cap(p.energy)} energy`}</Badge>
                  <Badge>{`${cap(p.pauseStyle)} pauses`}</Badge>
                  {Object.keys(p.pronunciations ?? {}).length > 0 && <Badge>{`${Object.keys(p.pronunciations ?? {}).length} words`}</Badge>}
                </View>
                <View className="flex-row items-center gap-1 border-t border-border pt-2">
                  <Button size="sm" variant="ghost" icon="pen" title={text("voices.edit")} onPress={() => setEditing({ id: p.id, data: { ...EMPTY, ...p, pronunciations: p.pronunciations ?? {} }, pron: toLines(p.pronunciations) })} />
                  <View className="flex-1" />
                  <IconButton icon="trash" look="plain" label={`${text("voices.delete")} ${p.name}`} onPress={() => void remove(p)} />
                </View>
              </Card>
            ))}
          </View>
        )}
      </View>
      <SidePanel open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? text("voices.formEdit") : text("voices.formNew")} where={text("nav.voices")} closeLabel={text("common.close")}>
        {editing && (
          <View className="gap-3">
            <Card className="gap-3">
              <Field label={text("voices.name")}><Input maxLength={60} value={editing.data.name} onChangeText={(v) => set("name", v)} placeholder={text("voices.namePlaceholder")} /></Field>
              <Field label={text("voices.language")}><View className="flex-row flex-wrap gap-2">{LANGUAGES.map(([v, l]) => <Chip key={v} on={editing.data.language === v} onPress={() => set("language", v)} label={l} />)}</View></Field>
              <Field label={text("voices.voice")}>
                <View className="flex-row flex-wrap gap-2">
                  <Chip on={!editing.data.voice} onPress={() => set("voice", null)} label={text("voices.auto")} />
                  {(system.data?.voices ?? []).map((v) => <Chip key={v.id} on={editing.data.voice === v.id} onPress={() => set("voice", v.id)} label={voiceName(v.name)} />)}
                </View>
              </Field>
              {coverage && !coverage[editing.data.language] && <Text className="text-[12.5px] text-warning">{text("voices.noLanguage")}</Text>}
            </Card>
            <Card className="gap-3">
              <Field label={text("voices.emotion")}><View className="flex-row flex-wrap gap-2">{EMOTIONS.map((v) => <Chip key={v} on={editing.data.emotion === v} onPress={() => set("emotion", v)} label={cap(v)} />)}</View></Field>
              <Field label={text("voices.energy")}><View className="flex-row flex-wrap gap-2">{ENERGIES.map((v) => <Chip key={v} on={editing.data.energy === v} onPress={() => set("energy", v)} label={cap(v)} />)}</View></Field>
              <Field label={text("voices.pauses")}><View className="flex-row flex-wrap gap-2">{PAUSES.map((v) => <Chip key={v} on={editing.data.pauseStyle === v} onPress={() => set("pauseStyle", v)} label={cap(v)} />)}</View></Field>
              <Slider label={text("voices.speedLabel")} value={editing.data.speed} min={0.5} max={2} step={0.01} format={(v) => `${v.toFixed(2)}×`} onDone={(v) => set("speed", v)} />
              <Slider label={text("voices.pitch")} value={editing.data.pitch} min={-30} max={30} step={1} format={(v) => `${v > 0 ? "+" : ""}${Math.round(v)}%`} onDone={(v) => set("pitch", Math.round(v))} />
            </Card>
            <Card className="gap-2">
              <Field label={text("voices.pron")}><TextArea value={editing.pron} onChangeText={(v) => setEditing((e) => e && { ...e, pron: v })} placeholder="Namora = Nuh-more-uh" /></Field>
              <Text className="text-[12px] text-muted">{text("voices.note")}</Text>
            </Card>
            <View className="flex-row gap-2.5">
              <View className="flex-1"><Button full variant="secondary" title={text("common.cancel")} onPress={() => setEditing(null)} /></View>
              <View className="flex-1"><Button full icon="check" loading={busy} disabled={!editing.data.name.trim()} title={busy ? text("voices.saving") : text("voices.save")} onPress={() => void save()} /></View>
            </View>
          </View>
        )}
      </SidePanel>
    </Page>
  );
}
