"use client";

import { Minus, Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Native <select> styled like the kit inputs: best mobile behaviour (OS picker) and full keyboard / screen-reader support. */
export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      {...props}
      className={cn(
        "h-12 w-full min-w-0 rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-attention dark:bg-input/30",
        className,
      )}
    >
      {children}
    </select>
  );
}

const MONTH_NAMES = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

type MonthPickerProps = {
  /** "YYYY-MM" or "" */
  value: string;
  onValueChange: (month: string) => void;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  /** Reference year for the range (default: current). */
  referenceYear?: number;
};

/** Month + year as two native selects (works the same in every browser, unlike <input type="month">). */
export function MonthPicker({ value, onValueChange, id, referenceYear, ...aria }: MonthPickerProps) {
  const now = referenceYear ?? new Date().getFullYear();
  const [y, m] = value ? value.split("-") : ["", ""];
  const years = Array.from({ length: 6 }, (_, i) => now - 4 + i);
  if (y && !years.includes(Number(y))) years.push(Number(y));
  years.sort((a, b) => a - b);
  const emit = (year: string, month: string) => onValueChange(year && month ? `${year}-${month}` : "");
  return (
    <div className="grid grid-cols-[1fr_7rem] gap-2" role="group" aria-label="חודש ושנה">
      <NativeSelect id={id} aria-label="חודש" value={m} onChange={(e) => emit(y || String(now), e.target.value)} {...aria}>
        <option value="">בחירת חודש</option>
        {MONTH_NAMES.map((name, i) => (
          <option key={name} value={String(i + 1).padStart(2, "0")}>
            {name}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect aria-label="שנה" value={y} onChange={(e) => emit(e.target.value, m || "01")}>
        <option value="">שנה</option>
        {years.map((yy) => (
          <option key={yy} value={String(yy)}>
            {yy}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

type StepperProps = {
  value: number;
  onValueChange: (n: number) => void;
  min?: number;
  max?: number;
  id?: string;
  label: string;
  "aria-describedby"?: string;
};

/** Whole-number input with big − / + buttons (touch friendly). */
export function Stepper({ value, onValueChange, min = 1, max = 500, id, label, ...aria }: StepperProps) {
  const set = (n: number) => onValueChange(Math.min(max, Math.max(min, Math.round(n))));
  return (
    <div className="flex items-center gap-2">
      <Button type="button" variant="outline" size="icon" aria-label={`פחות: ${label}`} disabled={value <= min} onClick={() => set(value - 1)}>
        <Minus aria-hidden="true" />
      </Button>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        aria-describedby={aria["aria-describedby"]}
        value={Number.isFinite(value) ? String(value) : ""}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          if (digits === "") return onValueChange(min);
          set(Number(digits));
        }}
        className="h-12 w-20 rounded-lg border border-input bg-transparent text-center text-lg tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      />
      <Button type="button" variant="outline" size="icon" aria-label={`עוד: ${label}`} disabled={value >= max} onClick={() => set(value + 1)}>
        <Plus aria-hidden="true" />
      </Button>
    </div>
  );
}
