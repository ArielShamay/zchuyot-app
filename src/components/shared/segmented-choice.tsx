"use client";

import { Check, type LucideIcon } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ChoiceOption<T extends string = string> = {
  value: T;
  label: string;
  description?: ReactNode;
  icon?: LucideIcon;
  disabled?: boolean;
};

type Props<T extends string> = {
  options: ChoiceOption<T>[];
  value: T | null;
  onValueChange: (value: T) => void;
  /** Accessible name when not wrapped in <FormField group>. */
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  name?: string;
  /** 1 = stacked big rows (default for long labels), 2 = two columns. Default: auto from option count. */
  columns?: 1 | 2;
  className?: string;
  /** "cards" (default): big radio rows. "pill": compact pill toggle (label + optional icon only). */
  variant?: "cards" | "pill";
};

/**
 * Big radio buttons (min 56px). Built on native radios, so arrow keys, Space and form semantics work
 * everywhere. The checked option shows a check icon, not just a colour.
 */
export function SegmentedChoice<T extends string>({
  options,
  value,
  onValueChange,
  name,
  columns,
  className,
  variant = "cards",
  ...aria
}: Props<T>) {
  const pill = variant === "pill";
  const autoName = useId();
  const groupName = name ?? autoName;
  const cols = columns ?? (options.length === 2 ? 2 : 1);
  return (
    <div
      role="radiogroup"
      aria-label={aria["aria-label"]}
      aria-describedby={aria["aria-describedby"]}
      aria-invalid={aria["aria-invalid"]}
      data-slot="segmented-choice"
      className={cn(
        pill
          ? "inline-flex w-fit gap-1 rounded-full bg-muted p-1"
          : cn("grid gap-2", cols === 2 ? "grid-cols-2" : "grid-cols-1"),
        className,
      )}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const checked = opt.value === value;
        return (
          <label
            key={opt.value}
            className={cn(
              "relative flex cursor-pointer items-center text-base transition-colors",
              "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
              pill
                ? "min-h-11 justify-center gap-2 rounded-full border border-transparent px-4 py-2"
                : "min-h-14 gap-3 rounded-2xl border-2 bg-card px-4 py-3",
              pill
                ? checked
                  ? "bg-hero font-bold text-brand-navy ring-1 ring-brand-navy/20"
                  : "text-muted-foreground hover:text-foreground"
                : checked
                  ? "border-primary bg-hero text-brand-navy"
                  : "border-input hover:bg-muted/60",
              opt.disabled && "cursor-not-allowed opacity-50",
            )}
          >
            <input
              type="radio"
              name={groupName}
              value={opt.value}
              checked={checked}
              disabled={opt.disabled}
              onChange={() => onValueChange(opt.value)}
              className="peer sr-only"
            />
            {Icon ? (
              <Icon className="size-5 shrink-0" aria-hidden="true" />
            ) : null}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={checked ? "font-bold" : "font-medium"}>
                {opt.label}
              </span>
              {opt.description ? (
                <span className="text-sm text-muted-foreground">
                  {opt.description}
                </span>
              ) : null}
            </span>
            {pill ? null : (
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                  checked
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input",
                )}
              >
                {checked ? <Check className="size-4" /> : null}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
