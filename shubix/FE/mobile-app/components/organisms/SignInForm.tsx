import { useEffect } from "react";
import { View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthForm } from "@mobile/hooks";
import { Eyebrow, Icon } from "@mobile/ui-mobile";
import { AuthCard } from "@shubix/ui/pages";
import { Logo } from "../atoms/Logo";
import { KeyboardScroll } from "../molecules/KeyboardScroll";
import { GradText, SoundBars } from "./HomeHero";

// the website's legal links under the form (components/molecules/Legal.tsx, compact): the pages the app has
const LEGAL = [["/terms", "legal.terms"], ["/privacy", "legal.privacy"], ["/contact", "legal.contact"]] as const;

/** Sign in, or create an account (the website's app/login/page.tsx on a phone): the dark studio band (the logo, the
 * three-line title, the soundtrack's bars), then the form sheet: the two tabs, the card with the fields (each says what
 * is wrong once left), the button that waits until the form is right, and the links. Logic: @mobile/hooks useAuthForm. */
export function SignInForm({ initial = "signin", back = false, next }: { initial?: "signin" | "signup"; back?: boolean; next?: string }) {
  // back: sent here by a screen (Make Reel signed out): signed in, back to it; a new account first enters its code
  const f = useAuthForm((signedUp) => signedUp ? router.replace(back ? { pathname: "/verify", params: { back: "1" } } : "/verify") : back && router.canGoBack() ? router.back() : router.replace((next ?? "/") as never));   // next: the page that needed an account (signed out on it)
  const { t: text } = f, insets = useSafeAreaInsets();
  useEffect(() => { if (initial !== "signin") f.setMode(initial); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <KeyboardScroll className="flex-1 bg-background" showsVerticalScrollIndicator={false}>
      <View className="min-h-[260px] overflow-hidden px-5 pb-10" style={{ paddingTop: Math.max(20, insets.top) }}>
        <LinearGradient colors={["#0d0a1c", "#1a1033", "#2a1030"]} locations={[0, 0.57, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", inset: 0 }} />
        <View className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-[#5b3df5] opacity-30" />
        <View className="absolute -right-24 top-10 h-64 w-64 rounded-full bg-[#c2307a] opacity-25" />
        <View className="flex-row items-center justify-between gap-3">
          <Logo height={44} />
          <View className="flex-row items-center gap-[7px] rounded-full border border-white/10 bg-white/5 px-[11px] py-[7px]">
            <View className="h-1.5 w-1.5 rounded-full bg-[#d8bd7b]" />
            <Text className="text-[10px] font-bold uppercase tracking-[1px] text-white/70">{text("nav.music")}</Text>
          </View>
        </View>
        <View className="mt-6">
          {/* the mockup "AppWelcome": the three-line title, its last line in the gold-pink-violet gradient */}
          <Text className="font-display text-[36px] leading-[40px] tracking-[-1.2px] text-[#f4f0e7]">{`${text("auth.welcome1")}\n${text("auth.welcome2")}`}</Text>
          <GradText text={text("auth.welcome3")} className="font-display text-[36px] leading-[40px] tracking-[-1.2px]" />
          <Text className="mt-3 max-w-[300px] text-[14px] leading-[21px] text-white/75">{text("auth.welcomeSub")}</Text>
        </View>
        <View className="absolute bottom-7 right-5 w-[118px] opacity-70"><SoundBars height={20} /></View>
      </View>

      <View className="-mt-5 rounded-t-[26px] border-t border-border bg-background px-4 pt-7" style={{ paddingBottom: Math.max(24, insets.bottom + 12) }}>
        <View className="mb-5 flex-row items-center justify-between gap-3">
          <View className="min-w-0 flex-1"><Eyebrow className="text-[10px] text-accent">SHUBIX ACCOUNT</Eyebrow><Text className="mt-1 text-[12px] text-muted">{text("auth.signIn")} · {text("auth.signUp")}</Text></View>
          <View className="flex-row items-center gap-[7px] rounded-full border border-border bg-surface px-[9px] py-1.5"><Icon name="shield" size={13} color="muted" /><Text className="text-[9px] font-bold tracking-[0.7px] text-muted">PRIVATE & SECURE</Text></View>
        </View>
        <AuthCard say={text} f={{ ...f, sending: f.busy, submit: () => void f.submit() }}
          forgot={<Text onPress={() => router.push("/forgot")} accessibilityRole="link" className="text-[12px] font-bold text-accent">{text("auth.forgotLink")}</Text>} />

        <View className="mt-6 flex-row flex-wrap justify-center gap-x-4 gap-y-1 border-t border-border/70 pt-3">
          {LEGAL.map(([href, key]) => <Text key={href} onPress={() => router.push(href)} accessibilityRole="link" className="py-1.5 text-xs text-muted">{text(key)}</Text>)}
        </View>
      </View>
    </KeyboardScroll>
  );
}
