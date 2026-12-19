"use client";

import { PlanGate } from "@/components/organisms/PlanGate";
import { useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BrandsPage, type BrandData } from "@shubix/ui/pages";
import { api, errorMessage } from "@/lib/api";
import { useText } from "@/hooks/useApi";
import { LANGUAGES, type Brand, type BrandInput } from "@/types/api";

/** fails with the words to show */
const said = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw new Error(errorMessage(e)); } };

export default function Page() {
  return (
    <PlanGate item="page:brand">
      <Brands />
    </PlanGate>
  );
}

/** My brands: the page is Shared/ui pages/brands.tsx, the same as the app's. Here: the website's lists, the logo
 * chosen as a file, and keeping a brand. */
function Brands() {
  const qc = useQueryClient(), text = useText();
  const brands = useQuery({ queryKey: ["brands"], queryFn: api.brands });
  const voices = useQuery({ queryKey: ["voices"], queryFn: api.voices });
  const fileRef = useRef<HTMLInputElement>(null), logo = useRef<File | null>(null), picked = useRef<((name: string | null) => void) | null>(null);
  return (
    <>
      <BrandsPage
        say={text}
        brands={brands.data}
        loading={brands.isLoading}
        error={brands.error ? errorMessage(brands.error) : null}
        retry={() => void brands.refetch()}
        voices={voices.data ?? []}
        languages={LANGUAGES}
        chooseLogo={() => new Promise((done) => { picked.current = done; if (fileRef.current) { fileRef.current.value = ""; fileRef.current.click(); } })}
        clearLogo={() => { logo.current = null; }}
        save={async (id, data: BrandData) => {
          const d = data as BrandInput;
          const b: Brand = await said(id ? api.updateBrand(id, d) : api.createBrand(d));
          if (logo.current) await said(api.uploadLogo(b.id, logo.current));
          logo.current = null;
          void qc.invalidateQueries({ queryKey: ["brands"] });
        }}
        remove={async (id) => { await said(api.deleteBrand(id)); void qc.invalidateQueries({ queryKey: ["brands"] }); }}
      />
      <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.webp" aria-label={text("brands.logo")} className="sr-only"
        onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f) logo.current = f; picked.current?.(f?.name ?? null); picked.current = null; }} />
    </>
  );
}
