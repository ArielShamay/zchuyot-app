import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Native <select> styled like <Input/> (accessible, easy to drive in tests). */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-12 w-full min-w-0 rounded-xl border border-input bg-field px-3 py-2 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function OfficialOnlyBanner() {
  return (
    <div role="note" className="mb-6 rounded-lg border border-attention/40 surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
      מותר להזין רק מידע ממקור רשמי
    </div>
  );
}
