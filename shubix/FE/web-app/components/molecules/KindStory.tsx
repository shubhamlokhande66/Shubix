"use client";

import { STUDIO_WORDS } from "@shubix/core/lib/studio-words";
import { useLang } from "@/lib/useLang";

/** Under a "make a Reel" page (the 2026 mockups): how it works in three steps, tips and questions. */
export function KindStory({ name, how, tips, faq }: { name: string; how: [string, string][]; tips: [string, string][]; faq: [string, string][] }) {
  const lang = useLang(), t = (w: string) => (lang === "en" ? w : STUDIO_WORDS[lang].get(w) ?? w);
  return (
    <section aria-label={`How ${name} works`} className="mt-8 grid gap-5 max-lg:hidden">
      <div><p className="sx-eyebrow m-0">{t(`How ${name} works`)}</p><h2 className="m-0 mt-2 font-[family-name:var(--font-display)] text-[32px] font-extrabold tracking-[-0.02em]">{t("What happens after you press the button")}</h2></div>
      <div className="grid grid-cols-3 gap-3.5">
        {how.map(([title, x], i) => (
          <div key={title} className="sx-panel grid content-start gap-2 p-5">
            <b className="sx-gold font-[family-name:var(--font-display)] text-[28px] font-extrabold leading-none">{i + 1}</b>
            <b className="text-[16px]">{t(title)}</b><p className="sx-muted m-0 text-[14px] leading-[1.65]">{t(x)}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-6">
        <div className="grid content-start gap-2.5">
          <h3 className="m-0 font-[family-name:var(--font-display)] text-[22px] font-extrabold">{t("Tips for a better result")}</h3>
          {tips.map(([tip, x]) => <div key={tip} className="sx-panel grid gap-1 px-4 py-3.5"><b className="text-[14px]">✦ {t(tip)}</b><p className="sx-muted m-0 text-[13px] leading-[1.6]">{t(x)}</p></div>)}
        </div>
        <div className="grid content-start gap-2.5">
          <h3 className="m-0 font-[family-name:var(--font-display)] text-[22px] font-extrabold">{t("Questions")}</h3>
          {faq.map(([q, a], i) => (
            <details key={q} className="sx-panel sx-faq px-[18px] py-3.5" open={i === 0}>
              <summary className="flex cursor-pointer items-center justify-between gap-3 text-[14.5px] font-bold">{t(q)}<span className="sx-faq-i sx-gold text-[22px] leading-none transition-transform duration-200">+</span></summary>
              <p className="sx-muted m-0 mt-2 text-[14px] leading-[1.65]">{t(a)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
