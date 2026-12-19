"use client";

import { useState } from "react";
import { RewardsPage as SharedRewards } from "@shubix/ui/pages";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeQuery as useQuery } from "@/lib/useSafeQuery";
import { api, errorMessage } from "@/lib/api";
import { useCredits, useText } from "@/hooks/useApi";
import { Badge, Button, Card, Heading, Icon } from "@/components/atoms";
import { EmptyState, ErrorBanner, StatTile } from "@/components/molecules";
import { Spinner } from "@/components/atoms";
import type { MyMarketing } from "@/lib/marketing";
import { AdSlot } from "@/components/organisms/AdSlot";

/** Invite & earn: the page is Shared/ui pages/rewards.tsx, the same as the app's; the affiliate program (cash payouts)
 * is the website's only, under it. Every rule (credits, limits, %) is the administrator's (Admin → Marketing); every word is in the CMS. */
export default function RewardsPage() {
  const text = useText(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-marketing"], queryFn: api.myMarketing, retry: false });
  const credits = useCredits();
  if (q.isLoading) return <Spinner label={text("rewards.loading")} />;
  if (credits.data && !credits.data.enabled) return <div className="mx-auto mt-6 max-w-md"><EmptyState icon="gift" title={text("nav.rewards")} hint={text("rewards.off")} /></div>;
  if (q.error || !q.data) return <ErrorBanner message={errorMessage(q.error ?? new Error("Not available."))} onRetry={() => void q.refetch()} />;
  const m = q.data;
  const said = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw new Error(errorMessage(e)); } };
  return (
    <SharedRewards
      say={text}
      m={m}
      link={m.link.startsWith("/") ? window.location.origin + m.link : m.link}
      copy={(link) => navigator.clipboard.writeText(link)}
      send={async (to, n) => {
        const r = await said(api.sendCredits(to, n));
        void qc.invalidateQueries({ queryKey: ["credits"] }); void qc.invalidateQueries({ queryKey: ["my-marketing"] });
        return r;
      }}
      setUsername={async (name) => { await said(api.setUsername(name)); void qc.invalidateQueries({ queryKey: ["my-marketing"] }); void qc.invalidateQueries({ queryKey: ["me"] }); }}
      extra={<>{m.affiliate.on && <Affiliate m={m} />}{/* cash payouts: the website only (the phone app has no affiliate program) */}<AdSlot place="rewards" /></>}
    />
  );
}

function Affiliate({ m }: { m: MyMarketing }) {
  const text = useText(), qc = useQueryClient(), a = m.affiliate, me = a.me;
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const apply = async () => { setBusy(true); setErr(null); try { await api.applyAffiliate(); void qc.invalidateQueries({ queryKey: ["my-marketing"] }); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };
  const rupee = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-5 md:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name="coins" size={19} /></span>
        <div className="min-w-[13rem] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Heading size="title" as="h2">{text("rewards.affTitle")}</Heading>
            {me && <Badge tone={me.status === "active" ? "success" : me.status === "pending" ? "warning" : "neutral"}>{me.status === "active" ? `${me.percent}%` : me.status}</Badge>}
          </div>
          <p className="m-0 mt-1 text-[12.5px] text-muted">{text("rewards.affLine", { percent: me?.percent ?? a.percent, months: me?.months ?? a.months })}</p>
          {me?.status === "active" && me.validUntil && (
            <p className="m-0 mt-1 text-[12px] font-semibold text-accent">{text("rewards.affUntil", { date: new Date(me.validUntil).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) })}</p>
          )}
        </div>
        {!me && a.applyOpen && <Button onClick={apply} loading={busy} icon="sparkle" className="w-full sm:w-auto">{text("rewards.affApply")}</Button>}
      </div>
      {err && <p className="m-0 text-[12.5px] text-danger">{err}</p>}
      {!me && !a.applyOpen && <p className="m-0 text-[12.5px] text-muted">{text("rewards.affClosed")}</p>}
      {me?.status === "pending" && <p className="m-0 rounded-xl bg-surface-2 px-3 py-2.5 text-[12.5px] text-muted">{text("rewards.affPending")}</p>}
      {me?.status === "paused" && <p className="m-0 rounded-xl bg-surface-2 px-3 py-2.5 text-[12.5px] text-muted">{text("rewards.affPaused")}</p>}
      {me?.status === "active" && (
        <>
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
            <StatTile value={rupee(me.due)} label={text("rewards.affDue")} />
            <StatTile value={rupee(me.paid)} label={text("rewards.affPaid")} />
            <StatTile value={me.sales} label={text("rewards.affSales")} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-[12px] text-muted">{text("rewards.affPayout", { min: a.minPayout })}</p>
            <Button href="/affiliate" icon="trend" size="sm">{text("aff.open")}</Button>
          </div>
          {me.recent.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{text("rewards.affRecent")}</span>
              {me.recent.map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-[12.5px]">
                  <span className="text-muted">{new Date(r.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {rupee(r.paid)}</span>
                  <b className="tabular-nums">+{rupee(r.commission)}</b>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
