import { useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { safeMessage } from "@mobile/utils";
import { useText } from "@mobile/hooks";
import { Page } from "@mobile/ui-mobile";
import { BrandsPage, type BrandLike } from "@shubix/ui/pages";
import { mobileApi } from "../lib/api";
import { PlanGate } from "../components/templates/PlanGate";

/** My brands: the page is Shared/ui pages/brands.tsx, the website's. Here: the app's lists, the logo from the gallery
 * and keeping a brand. Every text: Admin → CMS. */
const LANGUAGES = [{ id: "en", label: "English" }, { id: "hi", label: "Hindi" }, { id: "mr", label: "Marathi" }, { id: "hinglish", label: "Hinglish" }] as const;

export default function BrandsScreen() {
  return <PlanGate href="/brands"><Brands /></PlanGate>;
}

function Brands() {
  const text = useText(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["native-brands"], queryFn: mobileApi.brands, retry: false });
  const voices = useQuery({ queryKey: ["native-voices"], queryFn: mobileApi.voices, retry: false });
  const logo = useRef<ImagePicker.ImagePickerAsset | null>(null);
  const said = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw new Error(safeMessage(e instanceof Error ? e.message : "", text("reels.failed"))); } };
  const fresh = () => qc.invalidateQueries({ queryKey: ["native-brands"] });
  return (
    <Page>
      <BrandsPage
        say={text}
        brands={q.data as unknown as BrandLike[] | undefined}
        loading={q.isLoading}
        error={q.isError ? text("reels.failed") : null}
        retry={() => void q.refetch()}
        voices={voices.data ?? []}
        languages={LANGUAGES}
        chooseLogo={async () => {
          const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
          if (r.canceled || !r.assets[0]) return null;
          logo.current = r.assets[0];
          return r.assets[0].fileName ?? text("brands.logoAdded");
        }}
        clearLogo={() => { logo.current = null; }}
        save={async (id, v) => {
          const data = { ...v };
          const b = await said(id ? mobileApi.updateBrand(id, data) : mobileApi.createBrand(data));
          if (logo.current) await said(mobileApi.uploadLogo(String(b.id ?? id), logo.current));
          logo.current = null;
          await fresh();
        }}
        remove={async (id) => { await said(mobileApi.deleteBrand(id)); await fresh(); }}
      />
    </Page>
  );
}
