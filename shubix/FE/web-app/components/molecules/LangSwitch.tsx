"use client";

import { UI_LANGS } from "@shubix/core/lib/lang";
import { Icon } from "@/components/atoms/Icon";
import { useText } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { setLang, useLang } from "@/lib/useLang";
import { useTheme } from "@/lib/useTheme";

/** The app's language: English, हिन्दी, मराठी (every page's words change at once; kept on this device). */
export function LangSwitch({ className = "", full = false }: { className?: string; full?: boolean }) {
  const lang = useLang(), text = useText();
  return (
    <div role="radiogroup" aria-label={text("lang.label")} className={cn("inline-flex h-10 shrink-0 items-center gap-0.5 rounded-[14px] border border-border bg-[color-mix(in_srgb,var(--surface)_82%,transparent)] p-1", full && "w-full", className)}>
      {UI_LANGS.map((l) => (
        <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} lang={l.id} title={l.name} onClick={() => setLang(l.id)}
          className={cn("h-full min-w-9 flex-1 rounded-[10px] px-2 text-[12.5px] font-bold transition-colors", lang === l.id ? "bg-accent text-on-accent shadow-[0_6px_16px_-10px_var(--brand-glow)]" : "text-muted hover:bg-surface-2 hover:text-foreground")}>
          {full ? l.name : l.short}
        </button>
      ))}
    </div>
  );
}

/** A round light / dark button for the header (the menu has the full switch). */
export function ThemeButton({ className = "" }: { className?: string }) {
  const { theme, setPref } = useTheme(), text = useText(), dark = theme === "dark";
  return (
    <button type="button" onClick={() => setPref(dark ? "light" : "dark")} aria-label={text(dark ? "look.toLight" : "look.toDark")} title={text(dark ? "look.toLight" : "look.toDark")}
      className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full text-foreground transition-[background,transform] duration-200 hover:bg-surface-2 active:scale-95", className)}>
      <Icon name={dark ? "sun" : "moon"} size={19} />
    </button>
  );
}
