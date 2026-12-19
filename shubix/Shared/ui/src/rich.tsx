import { createElement, type ReactNode } from "react";
import { Box, Txt, cx, web } from "./tw";

/** A long text the administrator writes (Admin → CMS), as the website's RichText (components/molecules/RichText.tsx)
 * reads it: a line starting "## " is a heading, lines starting "- " make a list, a blank line starts a new paragraph;
 * inside a line **bold**, and [a link](/refunds): a link on the website, its words in the app. Drawn with the shared Box / Txt, so the app shows
 * it as the website does (it showed the "##" and "-" as they were written, 2026-12-18). */
export type RichBlock = { kind: "h"; text: string } | { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** the text in its blocks (pure: tested in FE/web-app/tests) */
export function richBlocks(text: string): RichBlock[] {
  const out: RichBlock[] = [];
  let list: string[] = [], para: string[] = [];
  const flushPara = () => { if (para.length) out.push({ kind: "p", text: para.join(" ") }); para = []; };
  const flushList = () => { if (list.length) out.push({ kind: "ul", items: list }); list = []; };
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    if (!line) { flushPara(); flushList(); }
    else if (line.startsWith("## ")) { flushPara(); flushList(); out.push({ kind: "h", text: line.slice(3) }); }
    else if (line.startsWith("- ")) { flushPara(); list.push(line.slice(2)); }
    else { flushList(); para.push(line); }
  }
  flushPara(); flushList();
  return out;
}

/** a line's **bold** words bold, a link's words plain */
export function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [], re = /\*\*(.+?)\*\*|\[(.+?)\]\((.+?)\)/g;
  let at = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(s))) {
    if (m.index > at) out.push(s.slice(at, m.index));
    out.push(m[1] ? <Txt key={i++} as="b" className="font-bold text-foreground">{m[1]}</Txt>
      // a link: on the website a real one (as its RichText); in the app its words
      : web ? createElement("a", { key: i++, href: m[3], className: "text-accent hover:underline", ...(m[3].startsWith("/") ? {} : { target: "_blank", rel: "noreferrer" }) }, m[2]) : m[2]);
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}

/** the blocks drawn: `className` the words' size and colour (the headings a little larger, in the page's colour) */
export function Rich({ text, className = "text-[14px] leading-[23px] text-muted" }: { text: string; className?: string }) {
  return (
    <Box className="gap-2">
      {richBlocks(text).map((b, k) =>
        b.kind === "h" ? <Txt key={k} as="h2" className="mt-2 font-display text-[17px] font-semibold leading-[24px] text-foreground">{b.text}</Txt>
        : b.kind === "p" ? <Txt key={k} className={className}>{inline(b.text)}</Txt>
        : <Box key={k} as="ul" className="gap-1.5">{b.items.map((li, i) => (
            <Box key={i} as="li" className="flex-row gap-2"><Txt as="span" className={className}>•</Txt><Txt as="span" className={cx("min-w-0 flex-1", className)}>{inline(li)}</Txt></Box>
          ))}</Box>)}
    </Box>
  );
}
