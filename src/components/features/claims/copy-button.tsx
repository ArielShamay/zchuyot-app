"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { notify } from "@/components/shared";
import { Button } from "@/components/ui/button";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      const done = document.execCommand("copy");
      document.body.removeChild(el);
      return done;
    } catch {
      return false;
    }
  }
}

/** Copies `text` to the clipboard and says so calmly. */
export function CopyButton({
  text,
  label = "העתקה",
  variant = "outline",
  size = "default",
  className,
}: {
  text: string;
  label?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg";
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={async () => {
        const done = await copyText(text);
        if (done) {
          setCopied(true);
          notify.success("הועתק ✓");
          setTimeout(() => setCopied(false), 2500);
        } else {
          notify.error("לא הצלחנו להעתיק. אפשר לסמן את הטקסט ולהעתיק ידנית.");
        }
      }}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {copied ? "הועתק" : label}
    </Button>
  );
}
