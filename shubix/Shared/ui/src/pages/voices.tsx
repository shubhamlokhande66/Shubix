import { useState } from "react";
import { Box, Txt, cx, pick } from "../tw";
import { useScreenKit, type Say } from "../screenKit";
import { CARD } from "./look";

/** Voice profiles (/voices, a Pro page): each person's own voices for voice-overs. One loader while it loads; the
 * profiles as cards (play a sample, edit, delete); the form in the side panel (the voices by name only: no engine or
 * vendor). Written ONCE for the website (components/organisms/VoiceProfiles.tsx) and the Android app (app/voices.tsx);
 * the website's look is the master. Each platform gives its data, how a sample is played and how a profile is kept. */
export interface VoiceData {
  name: string; voice: string | null; language: string; speed: number; pitch: number;
  energy: string; emotion: string; pauseStyle: string; pronunciations: Record<string, string>;
}
export type VoiceProfileLike = VoiceData & { id: string };
export interface VoicesProps {
  say: Say;
  profiles?: VoiceProfileLike[];
  loading: boolean;
  /** the list could not be read (its words) */
  error?: string | null;
  retry: () => void;
  /** the voices to choose from, and which languages they can speak */
  system: { id: string; name: string }[];
  coverage?: Record<string, boolean>;
  languages: readonly { id: string; label: string }[];
  /** keeps a profile (a new one when `id` is null); an Error with the words when it fails */
  save: (id: string | null, data: VoiceData) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** plays a profile's sample */
  play: (id: string) => Promise<void>;
}

const EMPTY: VoiceData = { name: "", voice: null, language: "en", speed: 1, pitch: 0, energy: "medium", emotion: "friendly", pauseStyle: "natural", pronunciations: {} };
const EMOTIONS = ["neutral", "friendly", "energetic", "calm", "serious"], ENERGIES = ["low", "medium", "high"], PAUSES = ["tight", "natural", "dramatic"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** a voice's name as people read it: no engine or vendor ("Kore · firm (AI, any language)" → "Kore · firm") */
const voiceName = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, "").replace(/^Microsoft\s+/, "").replace(/\s+Desktop$/, "");
const toLines = (p: Record<string, string> = {}) => Object.entries(p).map(([k, v]) => `${k} = ${v}`).join("\n");
const fromLines = (t: string) =>
  Object.fromEntries(t.split("\n").map((l) => l.split("=")).filter((p) => p.length >= 2 && p[0].trim() && p.slice(1).join("=").trim()).map((p) => [p[0].trim(), p.slice(1).join("=").trim()]));
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function VoicesPage({ say, profiles, loading, error, retry, system, coverage, languages, save, remove, play }: VoicesProps) {
  const K = useScreenKit();
  const [editing, setEditing] = useState<{ id: string | null; data: VoiceData; pron: string } | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null), [playError, setPlayError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [saveError, setSaveError] = useState<string | null>(null);
  const list = profiles ?? [];
  const startNew = () => { setSaveError(null); setEditing({ id: null, data: { ...EMPTY }, pron: "" }); };
  const set = <Key extends keyof VoiceData>(k: Key, v: VoiceData[Key]) => setEditing((e) => e && { ...e, data: { ...e.data, [k]: v } });
  async function preview(id: string) {
    setPlayError(null); setPreviewing(id);
    try { await play(id); } catch (e) { setPlayError(words(e)); } finally { setPreviewing(null); }
  }
  async function keep() {
    if (!editing || !editing.data.name.trim()) return;
    setBusy(true); setSaveError(null);
    try { await save(editing.id, { ...editing.data, pronunciations: fromLines(editing.pron) }); setEditing(null); K.tell("Voice profile saved", "success"); }
    catch (e) { setSaveError(words(e)); } finally { setBusy(false); }
  }
  async function drop(p: VoiceProfileLike) {
    if (!(await K.confirm({ title: say("voices.deleteTitle", { name: p.name }), ok: say("voices.delete"), danger: true }))) return;
    try { await remove(p.id); K.tell("Deleted", "success"); } catch (e) { K.tell(words(e), "error"); }
  }
  const opts = (l: readonly string[]) => l.map((v) => ({ value: v, label: cap(v) }));
  return (
    <Box className={pick("mx-auto w-full max-w-4xl gap-4", "gap-4")}>
      <Box className="flex-row items-end justify-between gap-4">
        <Box className="min-w-0 flex-1"><K.Hero title={say("nav.voices")} subtitle={say("voices.sub")} /></Box>
        {list.length > 0 && <K.Button size="sm" icon="plus" title={say("voices.new")} onPress={startNew} />}
      </Box>

      {/* one loader while either list loads */}
      {loading ? <K.Loader label={say("voices.loading")} /> : (
        <>
          {!!error && (
            <Box className="gap-2"><K.ErrorBanner message={error} /><Box className="self-start"><K.Button size="sm" variant="secondary" title={say("common.retry")} onPress={retry} /></Box></Box>
          )}
          {!!playError && <K.ErrorBanner message={playError} />}
          {!error && profiles && !list.length && (
            <K.Empty icon="mic" title={say("voices.none")} hint={say("voices.noneText")} action={<K.Button icon="plus" title={say("voices.new")} onPress={startNew} />} />
          )}
          {list.length > 0 && (
            <Box className={pick("grid gap-3 sm:grid-cols-2", "gap-3")}>
              {list.map((p) => {
                const n = Object.keys(p.pronunciations ?? {}).length;
                return (
                  <Box key={p.id} as="article" className={cx(CARD, "gap-3")}>
                    <Box className="flex-row items-center gap-3">
                      <K.IconTile icon="mic" tone="story" size={44} />
                      <Box className="min-w-0 flex-1">
                        <Txt as="b" lines={1} className="text-[14.5px] font-bold text-foreground">{p.name}</Txt>
                        <Txt as="span" className="text-[12px] text-muted">{languages.find((l) => l.id === p.language)?.label ?? ""}</Txt>
                      </Box>
                      <K.Button size="sm" variant="secondary" icon={previewing === p.id ? undefined : "play"} loading={previewing === p.id} title="Play" onPress={() => void preview(p.id)} />
                    </Box>
                    <Box className="flex-row flex-wrap gap-1.5">
                      <K.Badge tone="brand">{cap(p.emotion)}</K.Badge>
                      <K.Badge>{say("voices.speed", { n: p.speed.toFixed(2) })}</K.Badge>
                      <K.Badge>{`${cap(p.energy)} energy`}</K.Badge>
                      <K.Badge>{`${cap(p.pauseStyle)} pauses`}</K.Badge>
                      {n > 0 && <K.Badge>{`${n} words`}</K.Badge>}
                    </Box>
                    <Box className="flex-row items-center gap-1 border-t border-border pt-2">
                      <K.Button size="sm" variant="ghost" icon="pen" title={say("voices.edit")}
                        onPress={() => { setSaveError(null); setEditing({ id: p.id, data: { ...EMPTY, ...p, pronunciations: p.pronunciations ?? {} }, pron: toLines(p.pronunciations) }); }} />
                      <Box className="flex-1" />
                      <K.IconButton icon="trash" plain danger label={`${say("voices.delete")} ${p.name}`} onPress={() => void drop(p)} />
                    </Box>
                  </Box>
                );
              })}
            </Box>
          )}
        </>
      )}

      {/* the profile's form, in the side panel */}
      <K.SidePanel open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? say("voices.formEdit") : say("voices.formNew")} where={say("nav.voices")}
        footer={editing && <>
          {saveError ? <Txt as="span" className="mr-auto text-[12.5px] text-danger">{saveError}</Txt> : <Box className={pick("mr-auto", "hidden")} />}
          <K.Button variant="secondary" title={say("common.cancel")} onPress={() => setEditing(null)} />
          <K.Button icon="check" loading={busy} disabled={!editing.data.name.trim()} title={busy ? say("voices.saving") : say("voices.save")} onPress={() => void keep()} />
        </>}>
        {editing && (
          <K.Form label="Voice profile" onSubmit={() => void keep()} className="flex flex-col gap-3">
            <Box className={cx(CARD, "gap-3")}>
              <Box className={pick("grid gap-3 sm:grid-cols-2", "gap-3")}>
                <Box className={pick("sm:col-span-2", "")}>
                  <K.Field label={say("voices.name")}><K.Input maxLength={60} value={editing.data.name} onChange={(v) => set("name", v)} placeholder={say("voices.namePlaceholder")} /></K.Field>
                </Box>
                <K.Field label={say("voices.language")}>
                  <K.Select label={say("voices.language")} value={editing.data.language} onChange={(v) => set("language", v)} options={languages.map((l) => ({ value: l.id, label: l.label }))} />
                </K.Field>
                <K.Field label={say("voices.voice")}>
                  <K.Select label={say("voices.voice")} value={editing.data.voice ?? ""} onChange={(v) => set("voice", v || null)}
                    options={[{ value: "", label: say("voices.auto") }, ...system.map((v) => ({ value: v.id, label: voiceName(v.name) }))]} />
                </K.Field>
              </Box>
              {coverage && !coverage[editing.data.language] && <Txt className="text-[12.5px] text-warning">{say("voices.noLanguage")}</Txt>}
            </Box>
            <Box className={cx(CARD, "gap-3")}>
              <Box className={pick("grid gap-3 sm:grid-cols-3", "gap-3")}>
                <K.Field label={say("voices.emotion")}><K.Select label={say("voices.emotion")} value={editing.data.emotion} onChange={(v) => set("emotion", v)} options={opts(EMOTIONS)} /></K.Field>
                <K.Field label={say("voices.energy")}><K.Select label={say("voices.energy")} value={editing.data.energy} onChange={(v) => set("energy", v)} options={opts(ENERGIES)} /></K.Field>
                <K.Field label={say("voices.pauses")}><K.Select label={say("voices.pauses")} value={editing.data.pauseStyle} onChange={(v) => set("pauseStyle", v)} options={opts(PAUSES)} /></K.Field>
              </Box>
              <Box className={pick("grid gap-3 sm:grid-cols-2", "gap-3")}>
                <K.Slider label={say("voices.speedLabel")} value={editing.data.speed} min={0.5} max={2} step={0.01} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => set("speed", v)} />
                <K.Slider label={say("voices.pitch")} value={editing.data.pitch} min={-30} max={30} step={1} format={(v) => `${v > 0 ? "+" : ""}${Math.round(v)}%`} onChange={(v) => set("pitch", Math.round(v))} />
              </Box>
            </Box>
            <Box className={cx(CARD, "gap-2")}>
              <K.Field label={say("voices.pron")}><K.TextArea rows={4} value={editing.pron} onChange={(v) => setEditing((e) => e && { ...e, pron: v })} placeholder="Namora = Nuh-more-uh" /></K.Field>
              <Txt className="text-[12px] text-muted">{say("voices.note")}</Txt>
            </Box>
          </K.Form>
        )}
      </K.SidePanel>
    </Box>
  );
}
