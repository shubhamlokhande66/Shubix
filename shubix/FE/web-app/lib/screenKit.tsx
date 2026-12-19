"use client";

import NextLink from "next/link";
import type { ScreenKit } from "@shubix/ui/screenKit";
import { Avatar, Badge, Button, Heading, Toggle, Icon, IconButton, IconTile, Input, Select, Spinner, TextArea } from "@/components/atoms";
import { SidePanel } from "@/components/molecules/SidePanel";
import { confirmAction } from "@/components/molecules/ConfirmDialog";
import { EmptyState, ErrorBanner, Field, Hero, PasswordInput, StatTile } from "@/components/molecules";
import { OtpInput } from "@/components/molecules/OtpInput";
import { toast } from "@/lib/toast";
import { assetUrl } from "@/lib/api";
import type { Tone } from "@/lib/ui";

/** The website's atoms for the shared pages (Shared/ui screenKit.tsx): the same ones its own pages use. */
const COLOR = { accent: "var(--accent)", muted: "var(--muted)", foreground: "var(--foreground)", success: "var(--success)", danger: "var(--danger)", onAccent: "var(--on-accent)" } as const;
const TYPE = { text: "text", email: "email", name: "text", phone: "tel", number: "number", password: "password", username: "text" } as const;
const AUTO = { email: "email", name: "name", phone: "tel", username: "off" } as Record<string, string>;

export const webScreenKit: ScreenKit = {
  Button: ({ title, onPress, href, variant, size, icon, full, loading, disabled, submit }) =>
    href ? <Button href={href} variant={variant} size={size} icon={icon} full={full} loading={loading} onClick={onPress}>{title}</Button>
      : <Button type={submit ? "submit" : "button"} variant={variant} size={size} icon={icon} full={full} loading={loading} disabled={disabled} onClick={submit ? undefined : onPress}>{title}</Button>,
  Input: ({ value, onChange, placeholder, maxLength, invalid, onBlur, disabled, kind = "text" }) => (
    <Input type={TYPE[kind]} autoComplete={AUTO[kind]} autoCapitalize={kind === "username" || kind === "email" ? "none" : undefined} inputMode={kind === "number" ? "numeric" : undefined} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} onBlur={onBlur} disabled={disabled} aria-invalid={invalid || undefined} className={invalid ? "border-danger" : undefined} />
  ),
  TextArea: ({ value, onChange, placeholder, maxLength, rows = 5, onBlur }) => (
    <TextArea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} onBlur={onBlur} />
  ),
  Select: ({ label, value, onChange, options }) => (
    <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
  ),
  Field: ({ label, hint, error, ok, children }) => <Field label={label} hint={hint} error={error} ok={ok}>{children}</Field>,
  Password: ({ value, onChange, placeholder, invalid, fresh, onBlur, disabled }) => (
    <PasswordInput autoComplete={fresh ? "new-password" : "current-password"} placeholder={placeholder} value={value} invalid={invalid} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} disabled={disabled} />
  ),
  Avatar: (p) => <Avatar {...p} />,
  Heading: ({ size, children }) => <Heading size={size}>{children}</Heading>,
  Hero: (p) => <Hero {...p} />,
  Icon: ({ name, size, stroke, color }) => <Icon name={name} size={size} stroke={stroke} color={color ? COLOR[color] : undefined} />,
  IconTile: ({ icon, tone, size }) => <IconTile icon={icon} tone={tone as Tone} size={size} />,
  ErrorBanner: ({ message }) => <ErrorBanner message={message} />,
  Otp: (p) => <OtpInput {...p} />,
  Empty: ({ icon, title, hint, action }) => <EmptyState icon={icon} title={title} hint={hint} action={action} />,
  Loader: ({ label, small }) => <Spinner label={label} size={small ? "sm" : undefined} />,
  Link: ({ href, label, className, onPress, children }) =>
    /^[a-z]+:/.test(href) ? <a href={href} aria-label={label} className={className} onClick={onPress} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer">{children}</a>
      : <NextLink href={href} aria-label={label} className={className} onClick={onPress}>{children}</NextLink>,
  Form: ({ onSubmit, className, label, children }) => (
    <form aria-label={label} className={className} onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>
  ),
  Badge: ({ tone, icon, children }) => <Badge tone={tone}>{icon && <Icon name={icon} size={12} />}{children}</Badge>,
  IconButton: ({ icon, label, onPress, plain, danger }) => <IconButton icon={icon} label={label} size={34} iconSize={16} plain={plain} className={danger ? "text-danger" : undefined} onClick={onPress} />,
  SidePanel: ({ open, onClose, title, where, footer, children }) => <SidePanel open={open} onClose={onClose} title={title} where={where} footer={footer}>{children}</SidePanel>,
  Slider: ({ label, value, min, max, step, format, onChange }) => (
    <Field label={format(value) ? `${label} · ${format(value)}` : label}><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-11 accent-[var(--accent)]" /></Field>
  ),
  StatTile: (p) => <StatTile {...p} />,
  Toggle: (p) => <Toggle {...p} />,
  // eslint-disable-next-line @next/next/no-img-element
  Img: ({ src, label, className }) => <img src={assetUrl(src)} alt={label} className={className ?? "object-contain"} />,
  confirm: (a) => confirmAction({ title: a.title, body: a.body ?? "", ok: a.ok, danger: a.danger }),
  tell: (m, tone) => (tone === "error" ? toast.error(m) : toast.success(m)),
};
