import type { ReactNode } from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/shared/brand-logo";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/config/app";

/** Brand lockup: the logo + the app name. Decorative image only. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-center justify-center gap-3", className)}>
      <BrandLogo size={56} className="rounded-[14px]" />
      <span className="text-2xl font-bold tracking-wide text-brand-ink">{APP_NAME}</span>
    </p>
  );
}

/** Calm centered frame for auth-style pages (the single <main> of the page). */
export function AuthFrame({ children, tagline }: { children: ReactNode; tagline?: string }) {
  return (
    <main
      id="main"
      className="flex min-h-dvh w-full flex-col items-center justify-center surface-hero px-4 py-10"
    >
      <div className="flex w-full max-w-md flex-col gap-6">
        <div className="text-center">
          <BrandMark />
          {tagline ? <p className="mt-3 text-base text-muted-foreground">{tagline}</p> : null}
        </div>
        {children}
        <nav aria-label="מסמכים" className="flex justify-center gap-6 text-sm">
          <Link href="/privacy" className="min-h-11 content-center text-muted-foreground underline-offset-4 hover:underline">
            מדיניות פרטיות
          </Link>
          <Link href="/terms" className="min-h-11 content-center text-muted-foreground underline-offset-4 hover:underline">
            תנאי שימוש
          </Link>
        </nav>
      </div>
    </main>
  );
}
