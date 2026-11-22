"use client";

import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { agorotToInputText, parseShekels, shekelsToAgorot } from "@/components/shared";
import { cn } from "@/lib/utils";

type Props = Omit<ComponentProps<typeof Input>, "value" | "defaultValue" | "onChange" | "type" | "inputMode"> & {
  value: number | null;
  onValueChange: (agorot: number | null) => void;
};

function parse(text: string): number | null {
  const neg = /^\s*[-−–]/.test(text);
  const n = parseShekels(text);
  if (n === null) return null;
  const a = shekelsToAgorot(n);
  return neg ? -a : a;
}

function show(a: number | null) {
  if (a === null) return "";
  return `${a < 0 ? "-" : ""}${agorotToInputText(Math.abs(a))}`;
}

/** Like MoneyInput but allows a leading minus (payslip differences can be deductions). Value is integer agorot. */
export function SignedAmountInput({ value, onValueChange, className, placeholder = "0", ...rest }: Props) {
  const [text, setText] = useState(() => show(value));
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    if (value !== parse(text)) setText(show(value));
  }
  return (
    <div className="relative" dir="ltr">
      <Input
        {...rest}
        type="text"
        inputMode="text"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        className={cn("pe-10 text-lg tabular-nums text-start", className)}
        onChange={(e) => {
          const raw = e.target.value;
          if (!/^[\d.,\s₪\-−–]*$/.test(raw)) return;
          setText(raw);
          const next = parse(raw);
          setLast(next);
          onValueChange(next);
        }}
        onBlur={() => {
          const p = parse(text);
          if (p !== null) setText(show(p));
        }}
      />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-lg text-muted-foreground">
        ₪
      </span>
    </div>
  );
}
