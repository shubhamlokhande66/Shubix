import { Image, Linking, Pressable, Switch, View } from "react-native";
import { router } from "expo-router";
import type { ScreenKit } from "@shubix/ui/screenKit";
import type { IconName, Tone } from "@mobile/ui-core";
import { Avatar, Badge, Button, EmptyState, LoaderIcon, OtpInput, PasswordInput, ErrorBanner, Text, Field, Heading, Icon, IconButton, IconTile, Input, Select, ShubixLoader, SidePanel, Slider, TextArea, confirmAction, tell } from "@mobile/ui-mobile";
import { useText } from "@mobile/hooks";
import { Gold, StatTile, useColors } from "@mobile/ui-mobile";
import { mobileApi } from "./api";

/** The app's atoms for the shared pages (Shared/ui screenKit.tsx): the same ones its own screens use. */
const KEYS = {
  text: {}, name: { autoComplete: "name" }, number: { keyboardType: "number-pad" },
  email: { keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email" },
  phone: { keyboardType: "phone-pad", autoComplete: "tel" }, password: { secureTextEntry: true, autoCapitalize: "none" }, username: { autoCapitalize: "none", autoComplete: "off" },
} as const;
const open = (href: string) => (/^[a-z]+:/.test(href) ? void Linking.openURL(href) : router.push(href as never));

export const appScreenKit: ScreenKit = {
  Button: ({ title, onPress, href, variant, size, icon, full, loading, disabled }) => (
    <Button title={title} onPress={() => (href ? open(href) : onPress?.())} variant={variant} size={size} icon={icon as IconName | undefined} full={full} loading={loading} disabled={disabled} />
  ),
  Input: ({ value, onChange, placeholder, maxLength, invalid, onBlur, disabled, kind = "text" }) => (
    <Input editable={!disabled} value={value} onChangeText={onChange} placeholder={placeholder} maxLength={maxLength} invalid={invalid} onBlur={onBlur} {...KEYS[kind]} />
  ),
  TextArea: ({ value, onChange, placeholder, maxLength, onBlur }) => <TextArea value={value} onChangeText={onChange} placeholder={placeholder} maxLength={maxLength} onBlur={onBlur} />,
  Select: (p) => <Select {...p} />,
  Field: ({ label, hint, error, ok, children }) => <Field label={label} hint={hint} error={error} ok={ok}>{children}</Field>,
  Password: (p) => <AppPassword {...p} />,
  Avatar: (p) => <Avatar {...p} />,
  Heading: ({ size, children }) => <Heading size={size}>{children}</Heading>,
  Hero: ({ title, subtitle, center }) => (
    <View className={center ? "items-center" : ""}>
      <Heading size="page">{title}</Heading>
      {subtitle ? <Text className={`mt-2 text-[14px] leading-[22px] text-muted ${center ? "text-center" : ""}`}>{subtitle}</Text> : null}
    </View>
  ),
  Icon: ({ name, size, stroke, color }) => <Icon name={name as IconName} size={size} stroke={stroke} color={color === "onAccent" ? "#1a1405" : color} />,
  IconTile: ({ icon, tone, size }) => <IconTile icon={icon as IconName} tone={tone as Tone} size={size} />,
  ErrorBanner: ({ message }) => <ErrorBanner message={message} />,
  Otp: (p) => <OtpInput {...p} />,
  Empty: ({ icon, title, hint, action }) => <EmptyState icon={icon as IconName} title={title} hint={hint} action={action} />,
  Loader: ({ label, small }) => (small ? <LoaderIcon size={20} /> : <ShubixLoader size={64} label={label} />),
  Link: ({ href, label, className, onPress, children }) => (
    <Pressable onPress={() => { onPress?.(); open(href); }} accessibilityRole="link" accessibilityLabel={label} className={`active:opacity-80 ${className ?? ""}`}>{children}</Pressable>
  ),
  Form: ({ className, children }) => <View className={className}>{children}</View>,
  Badge: ({ tone, icon, children }) => <Badge tone={tone} icon={icon as IconName | undefined}>{children}</Badge>,
  IconButton: ({ icon, label, onPress, plain, danger }) => <IconButton icon={icon as IconName} label={label} onPress={onPress} size={34} iconSize={16} look={plain || danger ? "plain" : "box"} />,
  SidePanel: (p) => <Panel {...p} />,
  Slider: ({ label, value, min, max, step, format, onChange }) => <Slider label={label} value={value} min={min} max={max} step={step} format={format} onDone={onChange} />,
  StatTile: (p) => <StatTile {...p} />,
  Gold,
  Toggle: (p) => <AppToggle {...p} />,
  Img: ({ src, label }) => <Image source={{ uri: mobileApi.absoluteAsset(src) }} accessibilityLabel={label} style={{ width: "100%", height: "100%" }} resizeMode="contain" />,
  confirm: (a) => confirmAction({ title: a.title, body: a.body ?? "", ok: a.ok, danger: a.danger }),
  tell: (m, tone) => tell(m, tone === "error" ? "danger" : "success"),
};

/** the app's side panel has no footer of its own: its buttons go under the rest */
function Panel({ open, onClose, title, where, footer, children }: { open: boolean; onClose: () => void; title: string; where?: string; footer?: React.ReactNode; children: React.ReactNode }) {
  const text = useText();
  return (
    <SidePanel open={open} onClose={onClose} title={title} where={where} closeLabel={text("common.close")}>
      <View className="gap-3">{children}{footer ? <View className="flex-row flex-wrap items-center justify-end gap-2.5">{footer}</View> : null}</View>
    </SidePanel>
  );
}

function AppToggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  const look = useColors();
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="min-w-0 flex-1 text-[13.5px] font-semibold text-foreground">{label}</Text>
      <Switch value={on} onValueChange={onChange} trackColor={{ true: look.accent }} accessibilityLabel={label} />
    </View>
  );
}

function AppPassword({ value, onChange, placeholder, invalid, fresh, onBlur, disabled }: { value: string; onChange: (v: string) => void; placeholder?: string; invalid?: boolean; fresh?: boolean; onBlur?: () => void; disabled?: boolean }) {
  const text = useText();
  return <PasswordInput showLabel={text("auth.showPassword")} hideLabel={text("auth.hidePassword")} autoComplete={fresh ? "new-password" : "current-password"} placeholder={placeholder} value={value} invalid={invalid} onChangeText={onChange} onBlur={onBlur} editable={!disabled} />;
}
