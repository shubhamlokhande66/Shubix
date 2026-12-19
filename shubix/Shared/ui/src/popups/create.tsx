import { Box, Go, GoldFill, Txt, cx, pick } from "../tw";
import { useScreenKit, type Say } from "../screenKit";

/** The + (Create) sheet, "How do you want to make it?", written ONCE for the website and the Android app: Shubix auto
 * edit (the Beat Reel flow, gold, recommended) or Manual edit (the clips whole on the timeline). On the website both are
 * links (without script too); `go`: the app closes its sheet and opens the page. The window round it is the platform's. */
export const CREATE_AUTO = "/create/music", CREATE_MANUAL = "/create/manual";

export function CreateChoices({ say, close, go }: { say: Say; close: () => void; go?: (href: string) => void }) {
  const K = useScreenKit(), press = (href: string) => (go ? { onPress: () => go(href) } : { href });
  return (
    <>
      <Box className="h-1 w-10 self-center rounded-full bg-border sm:hidden" hidden />
      <Box className="flex-row items-center gap-3">
        <Txt as="h2" id="create-title" className="flex-1 font-display text-[20px] font-extrabold leading-[26px] sm:text-[22px]">{say("create.title")}</Txt>
        <K.IconButton icon="close" label={say("common.close")} plain onPress={close} />
      </Box>
      <Box className="gap-3 sm:flex-row">
        <Go {...press(CREATE_AUTO)} label={say("create.auto")} className={cx("gap-2 overflow-hidden rounded-[18px] sm:min-h-[190px] sm:flex-[1.3]",
          pick("border! border-accent/70! p-4! shadow-[0_10px_30px_-12px_var(--brand-glow)] outline-offset-2 transition-transform [background:linear-gradient(135deg,color-mix(in_srgb,var(--accent)_20%,transparent),color-mix(in_srgb,#8b6cff_14%,transparent))]! hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-accent", "border border-accent/70 p-4"))}>
          <GoldFill soft />
          <Box className="self-start rounded-[7px] bg-accent px-2 py-0.5"><Txt as="span" className="text-[10.5px] font-extrabold leading-[15px] text-on-accent">{say("create.rec")}</Txt></Box>
          <Box className="flex-row items-center gap-2.5">
            <Box className="h-10 w-10 items-center justify-center rounded-xl bg-accent"><K.Icon name="sparkle" size={18} color="onAccent" /></Box>
            <Txt as="b" className="flex-1 font-display text-[18px] font-extrabold leading-[24px]">{say("create.auto")}</Txt>
          </Box>
          <Txt as="span" className="text-[12.5px] leading-[17px] text-muted">{say("create.autoText")}</Txt>
        </Go>
        <Go {...press(CREATE_MANUAL)} label={say("create.manual")} className={cx("flex-row items-center gap-3 rounded-[18px] sm:min-h-[190px] sm:flex-1 sm:flex-col sm:items-start sm:gap-2",
          pick("border! border-border! p-3.5! sm:p-4! bg-surface-2! outline-offset-2 transition-colors hover:border-accent! focus-visible:outline-2 focus-visible:outline-accent", "border border-border bg-raised p-3.5"))}>
          <Box className="hidden h-[19px] sm:flex" hidden />
          <Box className={cx("h-10 w-10 items-center justify-center rounded-xl", pick("bg-[color-mix(in_srgb,var(--foreground)_8%,transparent)]", "bg-foreground/10"))}><K.Icon name="pen" size={18} color="foreground" /></Box>
          <Box className="flex-1 gap-0.5 sm:flex-none">
            <Txt as="b" className="font-display text-[15px] font-extrabold leading-[20px] sm:text-[18px]">{say("create.manual")}</Txt>
            <Txt as="span" className="text-[12.5px] leading-[17px] text-muted">{say("create.manualText")}</Txt>
          </Box>
          <Txt as="span" className="text-[18px] text-muted sm:hidden" hidden>›</Txt>
        </Go>
      </Box>
      <Txt className="text-center text-[11.5px] leading-[16px] text-muted">{say("create.note")}</Txt>
    </>
  );
}
