import type { ReactNode } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/config/app";

/** Brand lockup: small navy square + the app name. Decorative icon only. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-center justify-center gap-3", className)}>
      <span className="flex size-11 items-center justify-center rounded-[12px] surface-avatar text-brand-navy-foreground">
        <ShieldCheck className="size-6" strokeWidth={1.8} aria-hidden="true" />
      </span>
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
