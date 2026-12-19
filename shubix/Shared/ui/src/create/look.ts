import { pick } from "../tw";
/** The Create flow's colours and small looks: the website's studio (--bx-*), the app's theme */
export const INK = pick("text-[var(--bx-fg)]", "text-foreground"), DIM = pick("text-[var(--bx-dim)]", "text-foreground/45"), MUTED = pick("text-[var(--bx-muted)]", "text-muted"), GOLD = pick("text-[var(--bx-gold)]", "text-accent");
export const GOLD_BG = pick("bg-[image:var(--bx-gold-grad)]!", "overflow-hidden"), ON_GOLD = pick("text-[var(--bx-on-gold)]", "text-on-accent");
export const DISPLAY = pick("font-[family-name:var(--font-display)]", "font-display");
export const LINE = pick("border-[var(--bx-line2)]!", "border-foreground/[0.16]"), CARD = pick("bg-[var(--bx-card)]! border! border-[var(--bx-line)]!", "border border-foreground/10 bg-foreground/[0.05]");
export const HAIR = pick("border-[var(--bx-line)]", "border-foreground/10");
/** a person's language: the English template and its numbers (the website: fill, the app: useStudioText) */
export type Say = (t: string, v?: Record<string, string | number>) => string;
