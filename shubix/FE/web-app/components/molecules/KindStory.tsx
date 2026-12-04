/** Under a "make a Reel" page (the 2026 mockups): how it works in three steps, tips and questions. */
export function KindStory({ name, how, tips, faq }: { name: string; how: [string, string][]; tips: [string, string][]; faq: [string, string][] }) {
  return (
    <section aria-label={`How ${name} works`} className="mt-8 grid gap-5 max-lg:hidden">
      <div><p className="sx-eyebrow m-0">How {name} works</p><h2 className="m-0 mt-2 font-[family-name:var(--font-display)] text-[32px] font-extrabold tracking-[-0.02em]">What happens after you press the button</h2></div>
      <div className="grid grid-cols-3 gap-3.5">
        {how.map(([t, x], i) => (
          <div key={t} className="sx-panel grid content-start gap-2 p-5">
            <b className="sx-gold font-[family-name:var(--font-display)] text-[28px] font-extrabold leading-none">{i + 1}</b>
            <b className="text-[16px]">{t}</b><p className="sx-muted m-0 text-[14px] leading-[1.65]">{x}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-6">
        <div className="grid content-start gap-2.5">
          <h3 className="m-0 font-[family-name:var(--font-display)] text-[22px] font-extrabold">Tips for a better result</h3>
          {tips.map(([t, x]) => <div key={t} className="sx-panel grid gap-1 px-4 py-3.5"><b className="text-[14px]">✦ {t}</b><p className="sx-muted m-0 text-[13px] leading-[1.6]">{x}</p></div>)}
        </div>
        <div className="grid content-start gap-2.5">
          <h3 className="m-0 font-[family-name:var(--font-display)] text-[22px] font-extrabold">Questions</h3>
          {faq.map(([q, a], i) => (
            <details key={q} className="sx-panel sx-faq px-[18px] py-3.5" open={i === 0}>
              <summary className="flex cursor-pointer items-center justify-between gap-3 text-[14.5px] font-bold">{q}<span className="sx-faq-i sx-gold text-[22px] leading-none transition-transform duration-200">+</span></summary>
              <p className="sx-muted m-0 mt-2 text-[14px] leading-[1.65]">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
