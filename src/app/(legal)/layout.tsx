import type { ReactNode } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/features/auth/auth-frame";
import { APP_NAME } from "@/config/app";

/** Public, readable text pages (privacy policy, terms). No session needed (listed as public in src/proxy.ts). */
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="min-h-dvh w-full surface-hero px-4 py-10">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <Link href="/" className="self-center rounded-[12px]" aria-label={`${APP_NAME}: לעמוד הראשי`}>
          <BrandMark />
        </Link>
        <article className="legal-text rounded-[16px] bg-card p-6 text-base leading-7 ring-1 ring-border sm:p-8">{children}</article>
        <nav aria-label="מסמכים" className="flex justify-center gap-6 text-sm">
          <Link href="/privacy" className="min-h-11 content-center text-primary underline-offset-4 hover:underline">מדיניות פרטיות</Link>
          <Link href="/terms" className="min-h-11 content-center text-primary underline-offset-4 hover:underline">תנאי שימוש</Link>
          <Link href="/login" className="min-h-11 content-center text-primary underline-offset-4 hover:underline">כניסה</Link>
        </nav>
      </div>
    </main>
  );
}
