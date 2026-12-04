"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Card, Heading, Input, Select, Spinner, Toggle } from "@/components/atoms";
import { ErrorBanner, Field } from "@/components/molecules";
import { api, errorMessage, type AutopostAi } from "@/lib/api";

/** Admin → Autopost → AI & limits: every model, daily spending limit and voice Autopost uses, changed here (nothing is
 * fixed in the code). Saved values are used by the next video. */
export function AutopostAiSettings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "autopost-ai"], queryFn: api.autopostAi });
  const [d, setD] = useState<AutopostAi | null>(null);
  useEffect(() => { if (q.data) setD(q.data); }, [q.data]);
  const save = useMutation({ meta: { errorShown: true }, mutationFn: api.setAutopostAi, onSuccess: (v) => { qc.setQueryData(["admin", "autopost-ai"], v); setD(v); } });
  const [nv, setNv] = useState({ name: "", about: "", gender: "male" as "male" | "female" });
  if (q.isLoading || !d) return <Card className="grid place-items-center p-8">{q.isError ? <ErrorBanner message={errorMessage(q.error)} /> : <Spinner />}</Card>;
  const set = <K extends keyof AutopostAi>(k: K, v: AutopostAi[K]) => setD({ ...d, [k]: v });
  const num = (k: keyof AutopostAi) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value) as never);
  const changed = JSON.stringify(d) !== JSON.stringify(q.data);
  const on = d.voices.filter((v) => v.on);
  return (
    <Card className="grid gap-5">
      <div className="grid gap-1">
        <Heading as="h3">AI, voices and daily limits</Heading>
        <p className="m-0 text-[12.5px] text-muted">What Autopost&apos;s AI uses and may spend each day (India time). Over a limit, the video waits for the next day. Used from the next video on. Users&apos; own videos are not limited here: they use their credits.</p>
      </div>

      <section className="grid gap-3">
        <span className="text-[13.5px] font-semibold">Daily limits</span>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="AI (₹ a day)" hint="Scripts, their checks, words, the month plan, trends."><Input type="number" min={0} step={1} value={d.maxAiRupees} onChange={num("maxAiRupees")} /></Field>
          <Field label="Voice (letters a day)" hint="Sarvam: about ₹2 per 1,000 letters."><Input type="number" min={0} step={500} value={d.maxVoiceLetters} onChange={num("maxVoiceLetters")} /></Field>
          <Field label="Pictures (a day)" hint="About 100 a day are free on Cloudflare."><Input type="number" min={0} step={10} value={d.maxPictures} onChange={num("maxPictures")} /></Field>
        </div>
      </section>

      <section className="grid gap-3">
        <span className="text-[13.5px] font-semibold">AI models</span>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Writes scripts and words"><Input value={d.wordsModel} onChange={(e) => set("wordsModel", e.target.value)} /></Field>
          <Field label="Checks the scripts"><Input value={d.reviewModel} onChange={(e) => set("reviewModel", e.target.value)} /></Field>
          <Field label="Researches trends"><Input value={d.trendsModel} onChange={(e) => set("trendsModel", e.target.value)} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Thinking" hint="More thinking costs more.">
            <Select value={d.effort} onChange={(e) => set("effort", e.target.value as AutopostAi["effort"])}>
              {(["minimal", "low", "medium", "high"] as const).map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Scripts written at most" hint="A second only when the first is weak."><Input type="number" min={1} max={3} value={d.scriptTries} onChange={num("scriptTries")} /></Field>
          <Field label="Score a script needs (of 10)"><Input type="number" min={0} max={10} step={0.5} value={d.passScore} onChange={num("passScore")} /></Field>
        </div>
      </section>

      <section className="grid gap-2">
        <span className="text-[13.5px] font-semibold">AI prices (US$ per million tokens), to count what it spends</span>
        {d.prices.map((p, i) => (
          <div key={i} className="grid grid-cols-[1fr_7rem_7rem_auto] items-center gap-2">
            <Input aria-label="Model" value={p.model} onChange={(e) => set("prices", d.prices.map((x, k) => (k === i ? { ...x, model: e.target.value } : x)))} />
            <Input aria-label="Input price" type="number" min={0} step={0.01} value={p.input} onChange={(e) => set("prices", d.prices.map((x, k) => (k === i ? { ...x, input: Number(e.target.value) } : x)))} />
            <Input aria-label="Output price" type="number" min={0} step={0.01} value={p.output} onChange={(e) => set("prices", d.prices.map((x, k) => (k === i ? { ...x, output: Number(e.target.value) } : x)))} />
            <Button size="sm" variant="secondary" onClick={() => set("prices", d.prices.filter((_, k) => k !== i))}>Remove</Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => set("prices", [...d.prices, { model: "", input: 0, output: 0 }])}>Add a model</Button>
          <span className="ml-auto text-[12.5px] text-muted">₹ in a US$</span>
          <Input className="w-24" type="number" min={1} value={d.rupeesPerDollar} onChange={num("rupeesPerDollar")} />
        </div>
      </section>

      <section className="grid gap-2">
        <span className="text-[13.5px] font-semibold">Voices</span>
        <span className="text-[12px] text-muted">The AI picks the voice for the narrator and a different one for each character from the voices that are on. Users see the same voices in the app.</span>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Sarvam model"><Input value={d.voiceModel} onChange={(e) => set("voiceModel", e.target.value)} /></Field>
          <Field label="Male voice when none is chosen">
            <Select value={d.maleVoice} onChange={(e) => set("maleVoice", e.target.value)}>{on.filter((v) => v.gender === "male").map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}</Select>
          </Field>
          <Field label="Female voice when none is chosen">
            <Select value={d.femaleVoice} onChange={(e) => set("femaleVoice", e.target.value)}>{on.filter((v) => v.gender === "female").map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}</Select>
          </Field>
        </div>
        <div className="grid gap-1.5">
          {d.voices.map((v, i) => (
            <div key={v.name} className="flex flex-wrap items-center gap-3 rounded-xl border border-line px-3 py-2">
              <Toggle label={v.name} hint={`${v.gender} · ${v.about}`} on={v.on} onChange={(x) => set("voices", d.voices.map((o, k) => (k === i ? { ...o, on: x } : o)))} />
              <Button className="ml-auto" size="sm" variant="secondary" onClick={() => set("voices", d.voices.filter((_, k) => k !== i))}>Remove</Button>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_1.5fr_7rem_auto] items-end gap-2">
          <Field label="Add a Sarvam voice"><Input placeholder="sunny_hi_reels" value={nv.name} onChange={(e) => setNv({ ...nv, name: e.target.value.trim() })} /></Field>
          <Field label="How it sounds (for the AI)"><Input placeholder="young guy, casual Reels voice" value={nv.about} onChange={(e) => setNv({ ...nv, about: e.target.value })} /></Field>
          <Field label="Gender"><Select value={nv.gender} onChange={(e) => setNv({ ...nv, gender: e.target.value as "male" | "female" })}><option value="male">male</option><option value="female">female</option></Select></Field>
          <Button size="sm" variant="secondary" disabled={!/^[a-z]+(_[a-z]+)+$/.test(nv.name) || d.voices.some((v) => v.name === nv.name)}
            onClick={() => { set("voices", [...d.voices, { ...nv, on: true }]); setNv({ name: "", about: "", gender: "male" }); }}>Add</Button>
        </div>
      </section>

      <div className="flex items-center gap-2">
        <Button disabled={!changed || save.isPending} onClick={() => save.mutate(d)}>Save</Button>
        <Button variant="secondary" disabled={!changed || save.isPending} onClick={() => setD(q.data ?? null)}>Cancel</Button>
        {save.isPending && <Spinner />}
        {save.isSuccess && !changed && <span className="text-[12.5px] text-muted">Saved.</span>}
      </div>
      {save.isError && <ErrorBanner message={errorMessage(save.error)} />}
    </Card>
  );
}
