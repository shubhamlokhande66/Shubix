import { Card } from "@/components/atoms/Card";
import { Heading } from "@/components/atoms/Heading";
import { Icon } from "@/components/atoms/Icon";

/** The design's empty card: a round icon, a serif line, a hint and the next step. */
export function EmptyState({ title, hint, action, icon = "sparkle" }: { title: string; hint?: string; action?: React.ReactNode; icon?: string }) {
  return (
    <Card className="flex flex-col items-center gap-2.5 px-4 py-10 text-center md:py-14">
      <span className="sx-floaty grid h-16 w-16 place-items-center rounded-[20px] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-accent shadow-[0_14px_34px_-18px_var(--brand-glow)]">
        <Icon name={icon} size={24} />
      </span>
      <Heading as="span">{title}</Heading>
      {hint && <span className="max-w-sm text-[13.5px] leading-relaxed text-muted">{hint}</span>}
      {action && <div className="mt-1">{action}</div>}
    </Card>
  );
}
