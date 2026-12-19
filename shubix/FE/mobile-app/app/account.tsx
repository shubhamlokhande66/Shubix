import { router } from "expo-router";
import { View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi, useSignOut, useText } from "@mobile/hooks";
import { Button, Card, Page, ShubixLoader, Text } from "@mobile/ui-mobile";
import { passwordOk } from "@mobile/validations";
import { errorMessage } from "@mobile/api-client";
import { AccountPage } from "@shubix/ui/pages";
import { LangChoice, ThemeChoice } from "../components/molecules/ThemeToggle";
import { AdBanner } from "../components/molecules/AdBanner";
import { adChoicesNeeded, showAdChoices } from "../lib/ads";
import { mobileApi } from "../lib/api";
import { useCredits } from "../lib/data";

/** My account: the page is Shared/ui pages/account.tsx, the website's. Here: the app's data, its colour tiles and Your
 * credits (Google Play: nothing is bought in the app). Every text: Admin → CMS → My account. */
export default function AccountScreen() {
  const text = useText(), { me, refresh } = useApi(), credits = useCredits().data, qc = useQueryClient();
  const signOut = useSignOut(() => router.replace("/login"));
  const adChoices = useQuery({ queryKey: ["ad-choices"], queryFn: adChoicesNeeded });
  if (!me) return <Page><ShubixLoader size={64} /></Page>;
  if (!me.authEnabled) return <Page><View className="gap-3"><Card><Text className="text-[12.5px] text-muted">{text("account.noAccounts")}</Text></Card><LangChoice /><ThemeChoice /></View></Page>;
  const user = me.user;
  if (!user) return <Page><ShubixLoader size={64} /></Page>;
  const c = credits?.enabled ? credits : null;
  const said = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw new Error(errorMessage(e)); } };
  return (
    <Page>
      <AccountPage
        say={text}
        user={user}
        credits={c && { plan: c.plan, planName: c.planName ?? "", balance: c.balance ?? 0, monthly: c.monthly, extra: c.extra ?? 0, planEnds: c.planEnds ?? null }}
        planButton={{ href: "/credits", title: text("pricing.yourCredits") }}
        tiles
        look={<ThemeChoice />}
        ad={<AdBanner place="account" />}
        more={adChoices.data ? <Button variant="secondary" icon="shield" title={text("account.adChoices")} onPress={() => void showAdChoices()} /> : null}
        signOut={() => void signOut()}
        changePassword={async (cur, next) => { await said(mobileApi.changePassword(cur, next)); }}
        signOutEverywhere={async () => { await said(mobileApi.logoutEverywhere()); await refresh(); }}
        deleteAccount={async (password, email) => { await said(mobileApi.deleteAccount(password, email)); qc.clear(); await refresh(); router.replace("/login"); }}
        passwordOk={passwordOk}
      />
    </Page>
  );
}
