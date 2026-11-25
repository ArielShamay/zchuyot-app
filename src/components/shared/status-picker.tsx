"use client";

import { Check, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { FormField } from "./form-field";
import { MoneyInput } from "./money-input";
import { notify } from "./toast";

export type StatusOption<V extends string> = {
  value: V;
  label: string;
  /** Ask for something before saving: an amount (e.g. partially paid) or an optional note. */
  ask?: "amount" | "note";
};

export type StatusExtra = { note?: string; amountAgorot?: number };

type Props<V extends string> = {
  value: V;
  options: StatusOption<V>[];
  /** The badge / chip that shows the current status. */
  children: ReactNode;
  onSelectAction: (value: V, extra: StatusExtra) => Promise<ActionResult<unknown>>;
  /** Read-only viewers just see the badge. */
  canWrite?: boolean;
  /** Short heading in the menu, e.g. "שינוי סטטוס". */
  title?: string;
  /** One line under the heading, e.g. "ישנה את הבקשה כולה (3 קבלות)". */
  hint?: string;
  /** Default amount for options that ask for one. */
  defaultAmountAgorot?: number;
  className?: string;
  /** Stretch the trigger to the full width of its container (table cells). */
  block?: boolean;
};

/**
 * Click a status, pick any other one. Every status pill that the user can change goes through this,
 * so it behaves the same everywhere (claims, receipts, tasks, approvals).
 */
export function StatusPicker<V extends string>({
  value,
  options,
  children,
  onSelectAction,
  canWrite = true,
  title = "שינוי סטטוס",
  hint,
  defaultAmountAgorot,
  className,
  block,
}: Props<V>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState<StatusOption<V> | null>(null);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState<number | null>(defaultAmountAgorot ?? null);
  const [error, setError] = useState<string | null>(null);

  if (!canWrite) return <>{children}</>;

  const current = options.find((o) => o.value === value);

  const save = (opt: StatusOption<V>, extra: StatusExtra) => {
    startTransition(async () => {
      const res = await onSelectAction(opt.value, extra);
      if (res.ok) {
        notify.saved(`הסטטוס עודכן: ${opt.label} ✓`);
        setAsking(null);
        router.refresh();
      } else if (asking) setError(res.error);
      else notify.error(res.error);
    });
  };

  const choose = (opt: StatusOption<V>) => {
    if (opt.value === value && opt.ask !== "amount") return;
    if (opt.ask) {
      setNote("");
      setAmount(defaultAmountAgorot ?? null);
      setError(null);
      setAsking(opt);
      return;
    }
    save(opt, {});
  };

  return (
    <>
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger
          disabled={pending}
          data-slot="status-picker"
          aria-label={`${current?.label ?? "סטטוס"}. לחיצה לשינוי הסטטוס`}
          className={cn(
            "group relative z-10 inline-flex cursor-pointer items-center gap-1 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-60",
            block && "flex w-full rounded-md",
            className,
          )}
        >
          <span className={cn("contents", block && "flex w-full")}>{children}</span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180", block && "hidden")} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          <DropdownMenuLabel className="text-sm">{title}</DropdownMenuLabel>
          {hint ? <p className="px-2 pb-1 text-xs text-muted-foreground">{hint}</p> : null}
          <DropdownMenuSeparator />
          {options.map((o) => (
            <DropdownMenuItem key={o.value} data-status-option={o.value} onSelect={() => choose(o)} className="min-h-10 text-base">
              <Check className={cn("size-4", o.value === value ? "opacity-100" : "opacity-0")} aria-hidden="true" />
              {o.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={asking !== null} onOpenChange={(v) => !v && !pending && setAsking(null)}>
        <DialogContent className="sm:max-w-sm">
          {asking ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (asking.ask === "amount" && !(amount && amount > 0)) return setError("כדאי להזין כמה התקבל עד עכשיו.");
                save(asking, { note: note.trim() || undefined, amountAgorot: asking.ask === "amount" ? (amount ?? undefined) : undefined });
              }}
            >
              <DialogHeader>
                <DialogTitle className="text-lg">{asking.label}</DialogTitle>
                <DialogDescription className="text-base">
                  {asking.ask === "amount" ? "כמה כסף התקבל עד עכשיו בסך הכל?" : "אפשר להוסיף הערה קצרה. לא חובה."}
                </DialogDescription>
              </DialogHeader>
              {asking.ask === "amount" ? (
                <FormField label="כמה התקבל" required>
                  {(p) => <MoneyInput {...p} value={amount} onValueChange={setAmount} autoFocus />}
                </FormField>
              ) : (
                <FormField label="הערה" showOptional>
                  {(p) => <Textarea {...p} rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} autoFocus />}
                </FormField>
              )}
              {error ? (
                <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
                  {error}
                </p>
              ) : null}
              <DialogFooter className="gap-2 sm:flex-row-reverse sm:justify-start">
                <Button type="submit" size="lg" disabled={pending}>
                  {pending ? "שומר…" : "עדכון"}
                </Button>
                <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={() => setAsking(null)}>
                  ביטול
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
