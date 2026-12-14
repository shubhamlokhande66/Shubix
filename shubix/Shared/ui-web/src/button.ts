/** The website's one button, as Tailwind classes: the React atoms (<Button>, <IconButton>) and the studio's HTML use
 * these, so every button looks the same. primary: the brand gradient for the main action; secondary: a quiet surface;
 * ghost: no fill; danger: red. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-bold transition-[filter,border-color,background-color,color,box-shadow,translate,scale] duration-200 hover:-translate-y-0.5 disabled:pointer-events-none disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-0 active:scale-[.97] disabled:hover:translate-y-0";
const VARIANT: Record<ButtonVariant, string> = {
  // disabled: a solid, quieter look (never see-through: a button fixed over the page must not show the page through it)
  primary: "border border-transparent bg-gold text-on-accent shadow-[0_10px_30px_-10px_var(--brand-glow)] hover:brightness-105 hover:shadow-[0_16px_36px_-12px_var(--brand-glow)] disabled:[background:color-mix(in_srgb,var(--accent)_24%,var(--surface-2))] disabled:text-[color-mix(in_srgb,var(--accent)_72%,var(--foreground))]",
  secondary: "border border-[color-mix(in_srgb,var(--foreground)_16%,transparent)] bg-[color-mix(in_srgb,var(--surface)_70%,transparent)] text-foreground hover:border-accent/60 hover:bg-surface-2 disabled:bg-surface-2 disabled:text-muted",
  ghost: "border border-transparent bg-transparent text-foreground hover:bg-surface-2 disabled:text-muted",
  danger: "border border-danger/35 bg-surface text-danger shadow-[var(--shadow)] hover:border-danger/70 hover:bg-danger/5 disabled:bg-surface-2 disabled:text-[color-mix(in_srgb,var(--danger)_55%,var(--muted))]",
};
const SIZE: Record<ButtonSize, string> = {
  sm: "h-9 rounded-[12px] px-4 text-[12.5px]",
  md: "h-11 rounded-[14px] px-5 text-[13.5px]",
  lg: "h-[52px] rounded-[14px] px-7 text-[15px]",
};

export const buttonClass = ({ variant = "primary", size = "md", full = false }: { variant?: ButtonVariant; size?: ButtonSize; full?: boolean } = {}) =>
  [BASE, VARIANT[variant], SIZE[size], full && "w-full"].filter(Boolean).join(" ");

/** A round button with only an icon (back, undo, send…); its size is set where it is used. box: bordered surface;
 * plain: no border or fill (muted: grey); main: the brand gradient (send, apply). */
const ICON_LOOK = { box: "border border-border bg-surface text-foreground hover:text-accent", plain: "border-0 bg-transparent text-foreground hover:text-accent", muted: "border-0 bg-transparent text-muted hover:text-foreground", main: "border-0 bg-gold text-on-accent hover:brightness-110" };
export const iconButtonClass = (look: keyof typeof ICON_LOOK = "box") =>
  `grid shrink-0 place-items-center rounded-full p-0 transition-[color,filter] disabled:text-muted disabled:[filter:grayscale(.6)] ${ICON_LOOK[look]}`;
