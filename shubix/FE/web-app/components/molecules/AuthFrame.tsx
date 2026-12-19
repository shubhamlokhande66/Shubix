"use client";

import Link from "next/link";
import { Icon } from "@/components/atoms/Icon";
import { LogoTile } from "@/components/atoms/Logo";
import { useText } from "@/hooks/useApi";
import { AuthShell } from "@shubix/ui/pages";

/** The sign-in pages' frame (design: Forgot): back to sign in, the brand, then the card. With `title`: the shared one
 * (Shared/ui pages/authSteps.tsx, the app's too), the card with that title around `children`. */
export function AuthFrame({ title, children }: { title?: string; children: React.ReactNode }) {
  const text = useText();
  if (title) return <div className="min-h-svh"><AuthShell say={text} logo={<LogoTile height={56} />} title={title}>{children}</AuthShell></div>;
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-[420px] flex-col gap-4 px-6 py-7">
      <Link href="/login" className="flex items-center gap-2 text-[12.5px] font-bold text-muted hover:text-foreground">
        <Icon name="back" size={18} />
        {text("auth.back")}
      </Link>
      <div className="flex justify-center">
        <LogoTile height={56} />
      </div>
      {children}
    </div>
  );
}
