"use client";

import { useEffect, useState } from "react";

/** A Reel being made in Fast Studio, kept on this phone (components/studio/engine.ts, IndexedDB "brs-projects"). */
/** `status`: "ready" made by Shubix (it opens on Your Reel is ready), "draft" never made (it opens on its steps, where it was
 * left), "manual" a Manual edit (it opens in the editor) */
export type DraftStatus = "ready" | "draft" | "manual";
export type Draft = { id: string; name: string; kind?: string; dur?: number; updated: number; thumb?: string; two?: boolean; status: DraftStatus };
type Saved = { settings?: { rv?: { mine?: unknown }; manual?: boolean }; edit?: unknown[]; made?: boolean };
const statusOf = (st?: Saved): DraftStatus => st?.settings?.manual ? "manual" : st && st.made !== false && (st.edit?.length ?? 0) > 0 ? "ready" : "draft";

/** Fast Studio's drafts on this phone, newest first; read only (the studio owns the store and creates it).
 * A new `reload` value reads them again (after a delete). */
export function useDrafts(reload = 0): Draft[] | null {
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  useEffect(() => {
    let live = true;
    const done = (d: Draft[]) => live && setDrafts(d);
    try {
      const req = indexedDB.open("brs-projects");
      req.onupgradeneeded = () => req.transaction?.abort(); // nothing saved yet: do not create the store here
      req.onerror = () => done([]);
      req.onsuccess = () => {
        const dbx = req.result;
        if (!dbx.objectStoreNames.contains("meta")) {
          dbx.close();
          return done([]);
        }
        const all = dbx.transaction("meta", "readonly").objectStore("meta").getAll();
        all.onsuccess = () => {
          // two: Shubix AI's Reel and the creator's kept edit (Your Reel is ready, engine settings.rv)
          done(((all.result as (Draft & { state?: Saved })[]) ?? []).map(({ state, ...d }) => ({ ...d, two: !!state?.settings?.rv?.mine, status: statusOf(state) })).sort((a, b) => b.updated - a.updated));
          dbx.close();
        };
        all.onerror = () => {
          done([]);
          dbx.close();
        };
      };
    } catch {
      done([]);
    }
    return () => {
      live = false;
    };
  }, [reload]);
  return drafts;
}

export { clock } from "@shubix/utils";

/** Delete a draft from this phone: its entry and the files only it uses (a song or clip another draft or the recent
 * songs list still uses stays). Files a draft shares with another one, or with the recent songs, are kept (keptSweep in components/studio/engine.ts clears leftovers). */
export function deleteDraft(id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open("brs-projects"); } catch (e) { return reject(e); }
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const dbx = req.result;
      const stores = ["meta", "files", "songs"].filter((n) => dbx.objectStoreNames.contains(n));
      if (!stores.includes("meta")) { dbx.close(); return resolve(); }
      const tx = dbx.transaction(stores, "readwrite");
      const meta = tx.objectStore("meta"), all = meta.getAll();
      all.onsuccess = () => {
        type St = { song?: { fp?: string }; clips?: { fp?: string }[]; settings?: { bg?: string }; vo?: { fp?: string } };
        const keysOf = (st: St = {}) => [st.song?.fp, ...(st.clips ?? []).map((c) => c.fp), st.settings?.bg, st.vo?.fp].filter(Boolean).map((fp) => "f:" + fp);
        const list = (all.result as (Draft & { state?: St })[]) ?? [];
        const used = new Set<string>(), mine = new Set<string>();
        for (const p of list) for (const k of keysOf(p.state)) (p.id === id ? mine : used).add(k);
        const finish = () => {
          if (stores.includes("files")) for (const k of mine) if (!used.has(k)) tx.objectStore("files").delete(k);
          meta.delete(id);
        };
        if (stores.includes("songs")) {
          const songs = tx.objectStore("songs").getAll();
          songs.onsuccess = () => { for (const sg of (songs.result as { fp?: string }[]) ?? []) if (sg.fp) used.add("f:" + sg.fp); finish(); };
          songs.onerror = finish;
        } else finish();
      };
      tx.oncomplete = () => { dbx.close(); resolve(); };
      tx.onerror = () => { dbx.close(); reject(tx.error); };
    };
  });
}

/** The first video clip of a draft, for a playing preview on its card (Home: Continue Editing); null if it has none. */
export function draftPreview(id: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open("brs-projects"); } catch { return resolve(null); }
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const dbx = req.result;
      if (!dbx.objectStoreNames.contains("meta") || !dbx.objectStoreNames.contains("files")) { dbx.close(); return resolve(null); }
      const tx = dbx.transaction(["meta", "files"], "readonly"), got = tx.objectStore("meta").get(id);
      const end = (b: Blob | null) => { dbx.close(); resolve(b); };
      got.onerror = () => end(null);
      got.onsuccess = () => {
        const clips = ((got.result as { state?: { clips?: { fp?: string }[] } } | undefined)?.state?.clips ?? []).filter((c) => c.fp);
        const next = (i: number) => {
          if (i >= clips.length) return end(null);
          const f = tx.objectStore("files").get("f:" + clips[i].fp);
          f.onsuccess = () => { const b = f.result as Blob | undefined; if (b && b.type.startsWith("video/")) end(b); else next(i + 1); };
          f.onerror = () => next(i + 1);
        };
        next(0);
      };
    };
  });
}
