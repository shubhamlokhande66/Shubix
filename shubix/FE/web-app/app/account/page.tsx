"use client";

import { AccountPage as SharedAccount } from "@shubix/ui/pages";
import { ThemeChoice } from "@/components/molecules/ThemeToggle";
import { useQueryClient } from "@tanstack/react-query";
import { afterSignOut } from "@/lib/returnTo";
import { api, errorMessage } from "@/lib/api";
import { useCredits, useMe, useText } from "@/hooks/useApi";
import { Badge, Card, Spinner } from "@/components/atoms";
import { ErrorBanner, PageHeader } from "@/components/molecules";
import { passwordOk } from "@/lib/validate";
import { AdSlot } from "@/components/organisms/AdSlot";
import { useSafeQuery } from "@/lib/useSafeQuery";

/** Payments & receipts: every order (paid ones with their receipt number; the receipt itself was emailed). */
function Payments() {
  const text = useText();
  const q = useSafeQuery({ queryKey: ["my-payments"], queryFn: api.payments });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBanner message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  const list = q.data ?? [];
  if (!list.length) return <p className="m-0 text-[13px] text-muted">{text("account.noPayments")}</p>;
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[12.5px] text-muted">{text("account.paymentsNote")}</p>
      {list.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-border bg-surface px-4 py-3">
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[14px]">{p.label}</b>
            <span className="text-[12px] text-muted">{new Date(p.paidAt ?? p.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{p.receiptNo ? ` · ${p.receiptNo}` : ""}</span>
          </div>
          <b className="tabular-nums">₹{p.amount.toLocaleString("en-IN")}</b>
          <Badge tone={p.status === "paid" ? "success" : "neutral"}>{p.status === "paid" ? text("account.paid") : text("account.notPaid")}</Badge>
        </div>
      ))}
    </div>
  );
}

/** My account: the page is Shared/ui pages/account.tsx, the same as the app's. Here: the website's data, payments and
 * receipts, and its Upgrade / Manage plan. Every text is in Admin → CMS → My account. */
export default function AccountPage() {
  const me = useMe(), credits = useCredits(), text = useText(), qc = useQueryClient();
  if (me.isLoading) return <Spinner label={text("account.loading")} />;
  if (!me.data?.authEnabled)
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
        <PageHeader title={text("nav.myAccount")} />
        <Card><p className="m-0 text-[12.5px] text-muted">{text("account.noAccounts")}</p></Card>
        <ThemeChoice />
      </div>
    );
  const user = me.data.user;
  if (!user) return <Spinner label={text("account.signingIn")} />;
  const c = credits.data?.enabled ? credits.data : null, paid = !!c && c.plan !== "free";
  const said = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw new Error(errorMessage(e)); } };
  return (
    <SharedAccount
      say={text}
      user={user}
      credits={c}
      planButton={{ href: "/pricing", title: text(paid ? "account.manage" : "account.upgrade"), note: text("account.freeLine") }}
      payments={<Payments />}
      look={<ThemeChoice />}
      ad={<AdSlot place="account" />}
      signOut={() => void api.logout().then(afterSignOut)}
      changePassword={async (cur, next) => { await said(api.changePassword(cur, next)); }}
      signOutEverywhere={async () => { await said(api.logoutEverywhere()); await qc.invalidateQueries({ queryKey: ["me"] }); }}
      deleteAccount={async (password, email) => { await said(api.deleteAccount(password, email)); qc.clear(); afterSignOut(); }}
      passwordOk={passwordOk}
    />
  );
}
