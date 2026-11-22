"use client";

import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { parseShekels, shekelsToAgorot } from "./format";

const toAgorot = (text: string): number | null => {
  const s = parseShekels(text);
  return s === null ? null : shekelsToAgorot(s);
};

/** 152400 -> "1,524", 170718 -> "1,707.18" (no currency sign; the ₪ adornment is rendered separately). */
export function agorotToInputText(agorot: number | null): string {
  if (agorot === null) return "";
  const hasFraction = agorot % 100 !== 0;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(agorot / 100);
}

type Props = Omit<ComponentProps<typeof Input>, "value" | "defaultValue" | "onChange" | "type" | "inputMode"> & {
  /** Integer agorot, or null when empty. */
  value: number | null;
  onValueChange: (agorot: number | null) => void;
};

/**
 * Amount input with a ₪ adornment and a numeric keyboard. Value is integer agorot (never a float).
 * Accepts "1,524", "1524.5", "387,5". Wire it with <FormField>{(p) => <MoneyInput {...p} />}</FormField>.
 */
export function MoneyInput({ value, onValueChange, className, onBlur, placeholder = "0", ...rest }: Props) {
  const [text, setText] = useState(() => agorotToInputText(value));
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    // Value changed from outside (form reset, OCR suggestion): re-render the text unless it already means the same.
    setLastValue(value);
    if (value !== toAgorot(text)) setText(agorotToInputText(value));
  }
  return (
    <div className="relative">
      <Input
        {...rest}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        placeholder={placeholder}
        value={text}
        className={cn("pe-10 text-lg tabular-nums aria-invalid:border-attention aria-invalid:ring-attention/20", className)}
        onChange={(e) => {
          const raw = e.target.value;
          if (!/^[\d.,\s₪]*$/.test(raw)) return; // ignore letters
          setText(raw);
          const next = toAgorot(raw);
          setLastValue(next);
          onValueChange(next);
        }}
        onBlur={(e) => {
          const parsed = toAgorot(text);
          if (parsed !== null) setText(agorotToInputText(parsed));
          onBlur?.(e);
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-lg text-muted-foreground"
      >
        ₪
      </span>
    </div>
  );
}
