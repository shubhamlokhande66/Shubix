import { View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useText } from "@mobile/hooks";
import { ErrorBanner, Icon, Page, SectionHeader, ShubixLoader } from "@mobile/ui-mobile";
import { CreditCostList, MyCreditsCard } from "@shubix/ui/credits";
import type { IconName } from "@mobile/ui-core";
import { errorMessage } from "@mobile/api-client";
import { mobileApi } from "../lib/api";
import { RewardedAdCard } from "../components/molecules/AdBanner";
import { useCredits } from "../lib/data";

/** the accent icon the shared credits cards draw (Shared/ui credits) */
const AccentIcon = (p: { name: string; size: number; stroke?: number }) => <Icon {...p} name={p.name as IconName} color="accent" />;

/** Your plan and credits. Google Play: plans and credits are bought on the website only, so the app shows no prices, no
 * way to buy and no way there. Every text: Admin → CMS. */
export default function CreditsScreen() {
  const text = useText(), { need } = useLocalSearchParams<{ need?: string }>();
  const plans = useQuery({ queryKey: ["native-plans"], queryFn: mobileApi.pricing, staleTime: 300_000 });
  const credits = useCredits().data, mine = credits?.enabled ? credits : null;
  if (plans.isLoading) return <Page><ShubixLoader size={64} /></Page>;
  if (plans.error || !plans.data) return <Page><ErrorBanner message={errorMessage(plans.error ?? new Error("Credits are not available."))} /></Page>;
  return (
    <Page>
      <View className="gap-6 pb-4">
        {!!need && <Text className="text-center text-[14px] font-semibold text-muted">{text("credits.notInPlan")}</Text>}
        {mine && <MyCreditsCard c={mine} say={text} Icon={AccentIcon} />}
        <RewardedAdCard />
        <View className="gap-3">
          <SectionHeader title={text("pricing.costsTitle")} />
          <CreditCostList costs={plans.data.creditCosts} say={text} Icon={AccentIcon} />
        </View>
      </View>
    </Page>
  );
}
