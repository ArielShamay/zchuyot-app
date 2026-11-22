import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Plain <select> styled like <Input>. Works without JS (GET forms) and with every screen reader. */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      {...props}
      className={cn(
        "h-12 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-attention aria-invalid:ring-attention/20",
        className,
      )}
    />
  );
}
