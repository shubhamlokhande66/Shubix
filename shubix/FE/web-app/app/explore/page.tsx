"use client";

import { useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ExplorePage as SharedExplore } from "@shubix/ui/pages";
import { AdSlot } from "@/components/organisms/AdSlot";
import { WebFoot } from "@/lib/homeKit";
import { useList, useMe, useText } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { useSafeQuery as useQuery } from "@/lib/useSafeQuery";

/** a Reel of the feed: plays muted under the mouse; a click plays it with its sound, or stops it */
function Clip({ url }: { url: string; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  return (
    <video ref={video} src={url} muted loop playsInline preload="metadata" className="size-full object-cover"
      onMouseEnter={() => void video.current?.play().catch(() => undefined)} onMouseLeave={() => video.current?.pause()}
      onClick={() => { const v = video.current; if (!v) return; if (v.paused) { v.muted = false; void v.play().catch(() => undefined); } else v.pause(); }} />
  );
}
const Ad = () => <AdSlot place="reels" />;

/** Explore: the page is Shared/ui pages/explore.tsx, the same as the app's. Here: the website's data, its video tile and
 * ad, and the joined challenge kept in this browser. */
export default function ExplorePage() {
  const text = useText(), me = useMe(), qc = useQueryClient(), tips = useList("home.tips");
  const q = useQuery({ queryKey: ["explore"], queryFn: api.explore, staleTime: 60_000 });
  return (
    <WebFoot>
      <SharedExplore
        say={text}
        data={q.data}
        failed={q.isError}
        tips={tips}
        Clip={Clip}
        Ad={Ad}
        remember={(title) => { try { localStorage.setItem("shubix.challenge", title); } catch { /* private mode */ } }}
        canLike={!(me.data?.authEnabled && !me.data.user)}
        like={async (id) => { const x = await api.exploreLike(id); void qc.invalidateQueries({ queryKey: ["explore"] }); return x; }}
      />
    </WebFoot>
  );
}
