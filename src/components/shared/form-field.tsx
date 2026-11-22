"use client";

import { Info } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Props to spread onto the control so it is wired to the label, description and error. */
export type FieldControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
};

type FormFieldProps = {
  label: ReactNode;
  description?: ReactNode;
  /** Error text (calm, says what to do). Rendered in amber, announced politely. */
  error?: string;
  required?: boolean;
  /** Marks optional fields with "(לא חובה)". Default true when `required` is false and `showOptional` is set. */
  showOptional?: boolean;
  /** Use for radio groups / multi-control fields: renders a fieldset + legend instead of a label. */
  group?: boolean;
  /** Custom id (default: generated). */
  id?: string;
  className?: string;
  children: ReactNode | ((props: FieldControlProps) => ReactNode);
};

/**
 * Label + control + description + error, with aria-describedby/aria-invalid wiring.
 * `<FormField label="סכום" error={e}>{(p) => <MoneyInput {...p} />}</FormField>`
 * (the older plain `Field` still works for simple text inputs).
 */
export function FormField({
  label,
  description,
  error,
  required,
  showOptional,
  group,
  id,
  className,
  children,
}: FormFieldProps) {
  const autoId = useId();
  const baseId = id ?? `f${autoId.replace(/:/g, "")}`;
  const descId = description ? `${baseId}-desc` : undefined;
  const errId = error ? `${baseId}-error` : undefined;
  const describedBy = [descId, errId].filter(Boolean).join(" ") || undefined;
  const controlProps: FieldControlProps = {
    id: baseId,
    "aria-describedby": describedBy,
    ...(error ? { "aria-invalid": true as const } : {}),
    ...(required ? { "aria-required": true as const } : {}),
  };
  const labelText = (
    <>
      {label}
      {/* asterisk via CSS so it is not part of the label text (accessible name / getByLabel stay clean) */}
      {required ? <span aria-hidden="true" className="ms-1 after:content-['*']" /> : null}
      {!required && showOptional ? <span className="font-normal text-muted-foreground"> (לא חובה)</span> : null}
    </>
  );
  const body = (
    <>
      {description ? (
        <p id={descId} className="text-sm text-muted-foreground">
          {description}
        </p>
      ) : null}
      {typeof children === "function" ? children(controlProps) : children}
      <p id={errId} aria-live="polite" className={cn(error ? "flex items-start gap-1.5 text-sm font-medium text-attention" : "hidden")}>
        {error ? (
          <>
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </>
        ) : null}
      </p>
    </>
  );
  if (group) {
    return (
      <fieldset
        data-slot="form-field"
        className={cn("flex min-w-0 flex-col gap-2", className)}
        aria-describedby={describedBy}
      >
        <legend className="mb-1 text-base font-medium">{labelText}</legend>
        {body}
      </fieldset>
    );
  }
  return (
    <div data-slot="form-field" className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={baseId} className="text-base">
        {labelText}
      </Label>
      {body}
    </div>
  );
}
