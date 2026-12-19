import { createContext, useContext, type ComponentType, type ReactNode } from "react";

/** The atoms a shared page is built with, given by each platform from its own (same look, already): the website's
 * (FE/web-app/lib/screenKit.tsx) and the Android app's (FE/mobile-app/lib/screenKit.tsx). A shared page asks for them
 * with useScreenKit(); the props are the same on both sides, each kit turns them into its own atom's. */
export type KitTone = "brand" | "talk" | "story" | "song" | "photo" | "success" | "warning" | "danger" | "neutral" | string;
export interface KitButton {
  title: string; onPress?: () => void; href?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" | "lg";
  icon?: string; full?: boolean; loading?: boolean; disabled?: boolean;
  /** the form's own button (Enter in a field presses it on the website) */
  submit?: boolean;
}
export interface KitInput {
  value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; invalid?: boolean; onBlur?: () => void; disabled?: boolean;
  kind?: "text" | "email" | "name" | "phone" | "number" | "password" | "username";
}
export interface ScreenKit {
  Button: ComponentType<KitButton>;
  Input: ComponentType<KitInput>;
  TextArea: ComponentType<KitInput & { rows?: number }>;
  Select: ComponentType<{ label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }>;
  Field: ComponentType<{ label: string; hint?: string; error?: string; ok?: string; children: ReactNode }>;
  /** a password field with its show / hide eye (`fresh`: a new password, for the browser's keeper) */
  Password: ComponentType<{ value: string; onChange: (v: string) => void; placeholder?: string; invalid?: boolean; fresh?: boolean; onBlur?: () => void; disabled?: boolean }>;
  /** the person's round picture (their initials on a colour) */
  Avatar: ComponentType<{ email: string; size: number }>;
  Heading: ComponentType<{ size?: "page" | "title" | "section"; children: ReactNode }>;
  /** a page's title and the line under it */
  Hero: ComponentType<{ title: string; subtitle?: string; center?: boolean }>;
  Icon: ComponentType<{ name: string; size?: number; stroke?: number; color?: "accent" | "muted" | "foreground" | "success" | "danger" | "onAccent" }>;
  IconTile: ComponentType<{ icon: string; tone?: KitTone; size?: number }>;
  ErrorBanner: ComponentType<{ message: string }>;
  /** nothing here yet: an icon, the words and what to do */
  Empty: ComponentType<{ icon: string; title: string; hint?: string; action?: ReactNode }>;
  /** waiting (`small`: a little one beside something, not the page's) */
  Loader: ComponentType<{ label?: string; small?: boolean }>;
  /** a link to a page of the site or app, or out (mailto:, https:) */
  Link: ComponentType<{ href: string; label?: string; className?: string; onPress?: () => void; children: ReactNode }>;
  /** a form: on the website a <form> (Enter sends it, the browser's checks), in the app its children */
  Form: ComponentType<{ onSubmit: () => void; className?: string; label?: string; children: ReactNode }>;
  /** a small pill: a status, a setting */
  Badge: ComponentType<{ tone?: "neutral" | "brand" | "success" | "warning" | "danger"; icon?: string; children: string }>;
  /** a button that is only an icon (`plain`: no box round it; `danger`: red) */
  IconButton: ComponentType<{ icon: string; label: string; onPress: () => void; plain?: boolean; danger?: boolean }>;
  /** the panel that slides in from the side (a phone: from below), its buttons in `footer` */
  SidePanel: ComponentType<{ open: boolean; onClose: () => void; title: string; where?: string; footer?: ReactNode; children: ReactNode }>;
  /** a slider: its label with the value (`format`) */
  Slider: ComponentType<{ label: string; value: number; min: number; max: number; step?: number; format: (v: number) => string; onChange: (v: number) => void }>;
  /** a figure and its label, in a small tile */
  StatTile: ComponentType<{ value: string | number; label: string }>;
  /** the app's gold fill behind a gold square (a gradient picture); the website's is the bg-gold class */
  Gold?: ComponentType;
  /** the 6-digit code from an email, a box a digit; `onComplete` with the sixth */
  Otp: ComponentType<{ label: string; value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; invalid?: boolean; disabled?: boolean }>;
  /** an on / off switch with its words */
  Toggle: ComponentType<{ label: string; on: boolean; onChange: (v: boolean) => void }>;
  /** a picture from the page's server (a logo), filling its box as `fit` */
  Img: ComponentType<{ src: string; label: string; className?: string }>;
  /** asks before something that cannot be undone */
  confirm: (a: { title: string; body?: string; ok: string; danger?: boolean }) => Promise<boolean>;
  /** a pop-up note ("Sent") */
  tell: (message: string, tone?: "success" | "error") => void;
}

const Kit = createContext<ScreenKit | null>(null);
export function ScreenKitProvider({ kit, children }: { kit: ScreenKit; children: ReactNode }) {
  return <Kit.Provider value={kit}>{children}</Kit.Provider>;
}
export function useScreenKit(): ScreenKit {
  const k = useContext(Kit);
  if (!k) throw new Error("A shared page is drawn outside <ScreenKitProvider>.");
  return k;
}
/** the words: each platform's CMS text (Admin → CMS) */
export type Say = (key: string, v?: Record<string, string | number>) => string;
