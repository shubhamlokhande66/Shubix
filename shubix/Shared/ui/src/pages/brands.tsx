import { createElement, useState } from "react";
import { Box, Go, Txt, cx, pick, web } from "../tw";
import { useScreenKit, type Say } from "../screenKit";
import { CARD } from "./look";

/** My brands (/brands, a Pro page): each brand a card with its look (its background, its logo or initials, its colours),
 * Edit and Delete; a brand's details in the side panel. Written ONCE for the website (app/brands/page.tsx) and the
 * Android app (app/brands.tsx); the website's look is the master. Each platform gives its data, the logo picker (a
 * file on the website, the gallery on the phone) and how a brand is kept. Every text: Admin → CMS → Brands. */
export interface BrandColors { primary: string; secondary: string; accent: string }
export interface BrandData {
  name: string; colors: BrandColors; captionFont: string | null; headingFont: string | null;
  watermark: { enabled: boolean; position: string; opacity: number; scale: number };
  cta: string; language: string; voiceProfileId: string | null; scriptTone: string; captionStyle: string; style: string;
  visualStyle?: string | null; pace: string; trendId?: string | null; musicStyle: string; exportPreset: string;
}
export type BrandLike = BrandData & { id: string; logoUrl?: string | null };
export interface BrandsProps {
  say: Say;
  brands?: BrandLike[];
  loading: boolean;
  error?: string | null;
  retry: () => void;
  voices: { id: string; name: string }[];
  languages: readonly { id: string; label: string }[];
  /** picks a logo (kept by the platform until the brand is saved): its name, or null if none was picked */
  chooseLogo: () => Promise<string | null>;
  /** forgets a picked logo (a new form) */
  clearLogo: () => void;
  /** keeps a brand (a new one when `id` is null) and its picked logo; an Error with the words when it fails */
  save: (id: string | null, data: BrandData) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export const BRAND_EMPTY: BrandData = {
  name: "", colors: { primary: "#FFFFFF", secondary: "#111111", accent: "#D4B07A" }, captionFont: null, headingFont: null,
  watermark: { enabled: true, position: "br", opacity: 0.85, scale: 0.16 }, cta: "", language: "en", voiceProfileId: null, scriptTone: "",
  captionStyle: "minimal", style: "auto", visualStyle: null, pace: "balanced", trendId: null, musicStyle: "", exportPreset: "instagram_reel",
};
const CAPTION_STYLES = ["minimal", "bold", "karaoke", "highlight", "luxury"];
// watermark positions and paces: their names are texts (Admin → CMS → Brands)
const POSITIONS = [["br", "brands.posBR"], ["bl", "brands.posBL"], ["tr", "brands.posTR"], ["tl", "brands.posTL"], ["center", "brands.posC"]] as const;
const PACES = [["calm", "brands.paceCalm"], ["balanced", "brands.paceBalanced"], ["fast", "brands.paceFast"]] as const;
const STYLES: [string, string][] = [["viral", "Viral"], ["cinematic", "Cinematic"], ["luxury", "Luxury"], ["energetic", "Energetic"], ["storytelling", "Storytelling"],
  ["product_focus", "Product Focus"], ["social_native", "Social Native"], ["fast_trending", "Fast Trending"], ["minimal", "Minimal"], ["food", "Food"], ["travel", "Travel"], ["custom", "Custom"], ["auto", "Auto"]];
const LOOKS = ["luxury", "cinematic", "viral", "minimal", "energetic", "storytelling", "product_focus", "social_native"];
// the colours a brand picks from on a phone (it has no colour picker): light, dark and Shubix's own
const SWATCHES = ["#FFFFFF", "#111111", "#D4B07A", "#EBC66E", "#FF4F9A", "#8B6CFF", "#2FD6F0", "#2EE6B0", "#FF9A3D", "#C57F75", "#8AA988", "#829CC2"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace("_", " ");
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function BrandsPage({ say, brands, loading, error, retry, voices, languages, chooseLogo, clearLogo, save, remove }: BrandsProps) {
  const K = useScreenKit();
  const [editing, setEditing] = useState<{ id: string | null; data: BrandData; logoUrl: string | null; logo: string | null } | null>(null);
  const [busy, setBusy] = useState(false), [saveError, setSaveError] = useState<string | null>(null);
  const list = brands ?? [];
  const open = (id: string | null, data: BrandData, logoUrl: string | null) => { clearLogo(); setSaveError(null); setEditing({ id, data, logoUrl, logo: null }); };
  async function keep() {
    if (!editing || !editing.data.name.trim()) return;
    setBusy(true); setSaveError(null);
    try { await save(editing.id, editing.data); setEditing(null); K.tell("Brand saved", "success"); }
    catch (e) { setSaveError(words(e)); } finally { setBusy(false); }
  }
  async function drop(b: BrandLike) {
    if (!(await K.confirm({ title: say("brands.deleteTitle", { name: b.name }), body: say("brands.deleteText"), ok: say("reels.delete"), danger: true }))) return;
    try { await remove(b.id); K.tell("Brand deleted", "success"); } catch (e) { K.tell(words(e), "error"); }
  }
  const langName = (id: string) => languages.find((l) => l.id === id)?.label ?? "";
  return (
    <Box className={pick("mx-auto w-full max-w-5xl gap-4", "gap-4")}>
      <Box className="flex-row items-end justify-between gap-4">
        <Box className="min-w-0 flex-1"><K.Hero title={say("nav.myBrands")} subtitle={say("brands.sub")} /></Box>
        {list.length > 0 && <K.Button size="sm" icon="plus" title={say("brands.new")} onPress={() => open(null, { ...BRAND_EMPTY }, null)} />}
      </Box>
      {loading && <K.Loader />}
      {!!error && <Box className="gap-2"><K.ErrorBanner message={error} /><Box className="self-start"><K.Button size="sm" variant="secondary" title={say("common.retry")} onPress={retry} /></Box></Box>}
      {!loading && !error && brands && !list.length && (
        <K.Empty icon="star" title={say("brands.none")} hint={say("brands.sub")} action={<K.Button title={say("brands.create")} onPress={() => open(null, { ...BRAND_EMPTY }, null)} />} />
      )}

      {list.length > 0 && (
        <Box className={pick("grid gap-3 sm:grid-cols-2 lg:grid-cols-3", "gap-3")}>
          {list.map((b) => (
            <Box key={b.id} as="article" label={b.name} className={cx(CARD, "overflow-hidden p-0 md:p-0")}>
              {/* the brand's look: its background, its logo (else its initials) and its colours */}
              <Box className="relative h-28 items-center justify-center" style={{ backgroundColor: b.colors.secondary }}>
                {b.logoUrl ? <Box className="h-16 w-[60%] items-center justify-center"><K.Img src={b.logoUrl} label={`${b.name} logo`} className="max-h-16 max-w-full object-contain" /></Box>
                  : <Txt as="span" className="font-display text-[28px] font-semibold tracking-[-0.5px]" style={{ color: b.colors.primary }}>{b.name.slice(0, 2).toUpperCase()}</Txt>}
                <Box label={say("brands.colours")} className="absolute bottom-2 right-2 flex-row gap-1 rounded-full bg-black/35 p-1">
                  {Object.values(b.colors).map((c, i) => <Box key={i} className="h-3.5 w-3.5 rounded-full border border-white/40" style={{ backgroundColor: c }} />)}
                </Box>
              </Box>
              <Box className="gap-1 p-3.5">
                <Txt as="b" lines={1} className="text-[14.5px] font-bold text-foreground">{b.name}</Txt>
                <Txt as="span" lines={1} className="text-[12px] text-muted">{`${langName(b.language)} · ${say("brands.captions", { style: b.captionStyle })}`}</Txt>
              </Box>
              <Box className="flex-row items-center gap-1 border-t border-border px-2 py-1.5">
                <K.Button size="sm" variant="ghost" icon="pen" title={say("brands.edit")} onPress={() => open(b.id, { ...BRAND_EMPTY, ...b }, b.logoUrl ?? null)} />
                <Box className="flex-1" />
                <K.IconButton icon="trash" plain danger label={`${say("reels.delete")} ${b.name}`} onPress={() => void drop(b)} />
              </Box>
            </Box>
          ))}
        </Box>
      )}

      <K.SidePanel open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? say("brands.details") : say("brands.newTitle")} where={say("nav.myBrands")}>
        {editing && <Form say={say} editing={editing} setEditing={setEditing} voices={voices} languages={languages} chooseLogo={chooseLogo} busy={busy} error={saveError} keep={() => void keep()} />}
      </K.SidePanel>
    </Box>
  );
}

type Editing = { id: string | null; data: BrandData; logoUrl: string | null; logo: string | null };
function Form({ say, editing, setEditing, voices, languages, chooseLogo, busy, error, keep }: {
  say: Say; editing: Editing; setEditing: (f: (e: Editing | null) => Editing | null) => void; voices: { id: string; name: string }[];
  languages: readonly { id: string; label: string }[]; chooseLogo: () => Promise<string | null>; busy: boolean; error: string | null; keep: () => void;
}) {
  const K = useScreenKit();
  const [colorKey, setColorKey] = useState<keyof BrandColors | null>(null), [more, setMore] = useState(false);
  const d = editing.data;
  const set = <Key extends keyof BrandData>(k: Key, v: BrandData[Key]) => setEditing((e) => e && { ...e, data: { ...e.data, [k]: v } });
  const mark = (w: Partial<BrandData["watermark"]>) => set("watermark", { ...d.watermark, ...w });
  const pickColor = (k: keyof BrandColors, v: string) => set("colors", { ...d.colors, [k]: v.toUpperCase() });
  const colors: [keyof BrandColors, string][] = [["primary", say("brands.main")], ["secondary", say("brands.background")], ["accent", say("brands.accent")]];
  const two = pick("grid grid-cols-2 gap-2.5", "gap-3");
  return (
    <Box as="section" label={editing.id ? say("brands.details") : say("brands.newTitle")} className={cx(CARD)}>
      <K.Form onSubmit={keep} className="flex flex-col gap-3">
        <K.Field label={say("brands.name")}><K.Input maxLength={80} value={d.name} onChange={(v) => set("name", v)} placeholder={say("brands.namePlaceholder")} /></K.Field>
        <Box className="gap-2">
          <Box className="flex-row items-center justify-between gap-3">
            <Txt as="span" className="text-[12px] font-semibold text-muted">{say("brands.coloursLabel")}</Txt>
            <Box className="flex-row items-center gap-1.5">
              {colors.map(([k, label]) => web
                // the website: the browser's own colour picker under the dot
                ? createElement("label", { key: k, title: label, className: "relative h-[26px] w-[26px] shrink-0 cursor-pointer overflow-hidden rounded-full border-2 border-surface shadow-[0_0_0_1px_var(--border)]", style: { background: d.colors[k] } },
                    createElement("input", { type: "color", "aria-label": label, value: d.colors[k], onChange: (e: { target: { value: string } }) => pickColor(k, e.target.value), className: "absolute inset-0 cursor-pointer opacity-0" }))
                : <Go key={k} label={label} pressed={colorKey === k} onPress={() => setColorKey(colorKey === k ? null : k)}
                    className={cx("h-[26px] w-[26px] rounded-full border-2", colorKey === k ? "border-accent" : "border-surface")} style={{ backgroundColor: d.colors[k] }}><Box /></Go>)}
            </Box>
          </Box>
          {!web && colorKey && (
            <Box className="flex-row flex-wrap gap-2">
              {SWATCHES.map((c) => <Go key={c} label={c} onPress={() => pickColor(colorKey, c)} className={cx("h-8 w-8 rounded-full border", d.colors[colorKey] === c ? "border-accent" : "border-foreground/15")} style={{ backgroundColor: c }}><Box /></Go>)}
            </Box>
          )}
        </Box>
        <Box className="flex-row items-center justify-between gap-3">
          <Txt as="span" className="text-[12px] font-semibold text-muted">{say("brands.logo")}</Txt>
          <Box className="min-w-0 flex-row items-center gap-3">
            {editing.logo ? <Txt as="span" lines={1} className="min-w-0 text-[11px] text-muted">{editing.logo}</Txt> : editing.logoUrl ? <Txt as="span" className="text-[11px] text-success">{say("brands.logoAdded")}</Txt> : null}
            <K.Button size="sm" variant="secondary" title={editing.logoUrl || editing.logo ? say("brands.changeLogo") : say("brands.chooseLogo")}
              onPress={() => void chooseLogo().then((name) => name && setEditing((e) => e && { ...e, logo: name }))} />
          </Box>
        </Box>
        <Box className={two}>
          <K.Field label={say("brands.position")}>
            <K.Select label={say("brands.position")} value={d.watermark.position} onChange={(v) => mark({ position: v })} options={POSITIONS.map(([v, k]) => ({ value: v, label: say(k) }))} />
          </K.Field>
          <K.Slider label={say("brands.opacity", { n: Math.round(d.watermark.opacity * 100) })} value={d.watermark.opacity} min={0.1} max={1} step={0.05} format={() => ""} onChange={(v) => mark({ opacity: v })} />
        </Box>
        <K.Toggle label={say("brands.showLogo")} on={d.watermark.enabled} onChange={(v) => mark({ enabled: v })} />

        <Box className="mt-1"><K.Heading size="section">{say("brands.defaults")}</K.Heading></Box>
        <Box className={two}>
          <K.Field label={say("brands.style")}><K.Select label={say("brands.style")} value={d.style} onChange={(v) => set("style", v)} options={STYLES.map(([value, label]) => ({ value, label }))} /></K.Field>
          <K.Field label={say("brands.captionsLabel")}><K.Select label={say("brands.captionsLabel")} value={d.captionStyle} onChange={(v) => set("captionStyle", v)} options={CAPTION_STYLES.map((v) => ({ value: v, label: cap(v) }))} /></K.Field>
        </Box>
        <Box className={two}>
          <K.Field label={say("brands.language")}><K.Select label={say("brands.language")} value={d.language} onChange={(v) => set("language", v)} options={languages.map((l) => ({ value: l.id, label: l.label }))} /></K.Field>
          <K.Field label={say("brands.tone")}><K.Input maxLength={80} value={d.scriptTone} onChange={(v) => set("scriptTone", v)} placeholder={say("brands.tonePlaceholder")} /></K.Field>
        </Box>
        {/* the rest: all on the website (its master look), folded in the app */}
        {!web && <Go pressed={more} onPress={() => setMore(!more)} className="self-start"><Txt as="span" className="text-[12.5px] font-bold text-accent">{`${more ? "▾" : "▸"} ${say("brands.more")}`}</Txt></Go>}
        {(more || web) && (
          <Box className="gap-2.5">
            <Box className={two}>
              <K.Field label={say("brands.voice")}>
                <K.Select label={say("brands.voice")} value={d.voiceProfileId ?? ""} onChange={(v) => set("voiceProfileId", v || null)} options={[{ value: "", label: say("brands.none2") }, ...voices.map((v) => ({ value: v.id, label: v.name }))]} />
              </K.Field>
              <K.Field label={say("brands.pace")}><K.Select label={say("brands.pace")} value={d.pace} onChange={(v) => set("pace", v)} options={PACES.map(([v, k]) => ({ value: v, label: say(k) }))} /></K.Field>
            </Box>
            <K.Field label={say("brands.look")}>
              <K.Select label={say("brands.look")} value={d.visualStyle ?? ""} onChange={(v) => set("visualStyle", v || null)} options={[{ value: "", label: say("brands.none2") }, ...LOOKS.map((v) => ({ value: v, label: cap(v) }))]} />
            </K.Field>
            <K.Field label={say("brands.cta")}><K.Input maxLength={100} value={d.cta} onChange={(v) => set("cta", v)} placeholder={say("brands.ctaPlaceholder")} /></K.Field>
            <K.Field label={say("brands.music")}><K.Input maxLength={100} value={d.musicStyle} onChange={(v) => set("musicStyle", v)} placeholder={say("brands.musicPlaceholder")} /></K.Field>
          </Box>
        )}

        {!!error && <K.ErrorBanner message={error} />}
        <Box className="flex-row gap-2.5">
          <Box className="flex-1"><K.Button full variant="secondary" title={say("brands.cancel")} onPress={() => setEditing(() => null)} /></Box>
          <Box className="flex-1"><K.Button full submit loading={busy} disabled={!d.name.trim()} title={busy ? say("brands.saving") : say("brands.save")} onPress={keep} /></Box>
        </Box>
      </K.Form>
    </Box>
  );
}
