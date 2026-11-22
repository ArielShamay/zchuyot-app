"use client";

import { CalendarDays } from "lucide-react";
import { useId, useRef, useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatDate, parseDisplayDate, toISODate } from "./format";

type Props = Omit<ComponentProps<typeof Input>, "value" | "defaultValue" | "onChange" | "type" | "min" | "max"> & {
  /** ISO date "yyyy-MM-dd" or "" when empty. */
  value: string;
  /** Called with a valid ISO date, or "" when cleared/invalid. */
  onValueChange: (iso: string) => void;
  /** ISO bounds for the native picker and validation. */
  min?: string;
  max?: string;
  pickerLabel?: string;
};

/** Auto-insert dots while typing digits: 18112026 -> 18.11.2026. */
export function maskDisplayDate(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean);
  return parts.join(".");
}

/**
 * Date field typed as dd.mm.yyyy (numeric keyboard) with a calendar button that opens the native date picker.
 * Value is an ISO string, so it round-trips with <input type="date"> and the database.
 */
export function DateInput({
  value,
  onValueChange,
  min,
  max,
  pickerLabel = "בחירת תאריך מלוח שנה",
  className,
  onBlur,
  "aria-describedby": describedBy,
  "aria-invalid": ariaInvalid,
  ...rest
}: Props) {
  const [text, setText] = useState(() => (value ? formatDate(value) : ""));
  const [lastValue, setLastValue] = useState(value);
  const [touchedInvalid, setTouchedInvalid] = useState(false);
  const pickerRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  if (value !== lastValue) {
    setLastValue(value);
    setText(value ? formatDate(value) : "");
    setTouchedInvalid(false);
  }

  const outOfRange = (iso: string) => (min && iso < min) || (max && iso > max);
  const emit = (iso: string) => {
    setLastValue(iso);
    onValueChange(iso);
  };

  const invalid = touchedInvalid || ariaInvalid === true || ariaInvalid === "true";
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Input
          {...rest}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          placeholder="31.12.2026"
          maxLength={10}
          value={text}
          aria-invalid={invalid || undefined}
          aria-describedby={[describedBy, touchedInvalid ? hintId : null].filter(Boolean).join(" ") || undefined}
          className={cn("pe-12 text-start tabular-nums aria-invalid:border-attention aria-invalid:ring-attention/20", className)}
          onChange={(e) => {
            const masked = maskDisplayDate(e.target.value);
            setText(masked);
            setTouchedInvalid(false);
            const d = masked.length === 10 ? parseDisplayDate(masked) : null;
            const iso = d ? toISODate(d) : "";
            emit(iso && !outOfRange(iso) ? iso : "");
          }}
          onBlur={(e) => {
            if (text !== "") {
              const d = parseDisplayDate(text);
              setTouchedInvalid(!d || Boolean(outOfRange(toISODate(d))));
            }
            onBlur?.(e);
          }}
        />
        <button
          type="button"
          aria-label={pickerLabel}
          className="absolute inset-y-1 end-1 flex w-10 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() => {
            const el = pickerRef.current;
            if (!el) return;
            if (typeof el.showPicker === "function") {
              try {
                el.showPicker();
                return;
              } catch {
                /* fall through to focus */
              }
            }
            el.focus();
            el.click();
          }}
        >
          <CalendarDays className="size-5" aria-hidden="true" />
        </button>
        {/* Native picker: visually hidden but present, so mobile browsers show their own date wheel. */}
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const iso = e.target.value;
            setText(iso ? formatDate(iso) : "");
            setTouchedInvalid(false);
            emit(iso);
          }}
          className="pointer-events-none absolute end-0 bottom-0 size-px opacity-0"
        />
      </div>
      {touchedInvalid ? (
        <p id={hintId} className="text-sm text-attention">
          אפשר להקליד תאריך כך: 31.12.2026, או לבחור מלוח השנה.
        </p>
      ) : null}
    </div>
  );
}
