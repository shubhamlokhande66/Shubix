/** The website's chip (a pill to pick one of a few: a tab, a filter, a style), as Tailwind classes for the React
 * <Chip> and the studio's HTML. Chosen: `on`, or aria-pressed="true" on the element. */
const BASE = "inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3.5 text-[12.5px] font-semibold transition-[background,border-color,color,scale] duration-200 active:scale-95";
const OFF = "border-[color-mix(in_srgb,var(--foreground)_16%,transparent)] bg-transparent text-muted hover:border-accent/50 hover:text-foreground aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent";

export const chipClass = (on = false) => `${BASE} ${on ? "border-accent bg-accent text-on-accent" : OFF}`;
