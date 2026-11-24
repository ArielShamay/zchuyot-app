"use client";

import {
  BellRing,
  CalendarClock,
  ChevronLeft,
  ListChecks,
  PackageCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { snoozeHomeActionAction } from "@/server/actions/home";

const ICONS: Record<string, LucideIcon> = {
  task: ListChecks,
  ready_to_submit: PackageCheck,
  unallocated_money: Wallet,
  deadline: CalendarClock,
};

type Props = {
  id: string;
  kind: string;
  title: string;
  detail: string;
  link: string;
  attention: boolean;
  /** First / most urgent card: filled primary button instead of outline. */
  primary?: boolean;
};

/** One "what needs me now" card with the gentle "תזכיר לי מחר" snooze. Mobile: one compact row. */
export function HomeActionCard({ id, kind, title, detail, link, attention, primary }: Props) {
  const Icon = ICONS[kind] ?? BellRing;
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <article
      data-slot="action-card"
      className={cn(
        "grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 rounded-xl bg-card p-4 ring-1 ring-border",
        "md:flex md:flex-col md:items-stretch md:gap-3 md:p-5",
      )}
    >
      <span
        className={cn(
          "flex size-12 shrink-0 items-center justify-center rounded-xl",
          attention ? "surface-attention-soft text-attention-soft-foreground" : "surface-accent text-primary",
        )}
      >
        <Icon className="size-6" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        {attention ? (
          <span className="mb-1 inline-flex h-7 items-center rounded-full surface-attention-soft px-3 text-[13px] font-bold text-attention-soft-foreground">
            כדאי השבוע
          </span>
        ) : null}
        <h3 className="text-lg leading-snug font-bold text-brand-ink">{title}</h3>
        {detail ? <p className="mt-0.5 text-[15px] text-muted-foreground">{detail}</p> : null}
      </div>
      <div className="contents md:mt-auto md:flex md:flex-wrap md:items-center md:gap-2 md:pt-1">
        <Button
          asChild
          variant={primary ? "default" : "outline"}
          className={cn(
            "rounded-full max-md:size-11 max-md:p-0",
            "md:h-11 md:px-6",
            !primary && "bg-card text-primary ring-1 ring-primary",
          )}
        >
          <Link href={link}>
            <span className="max-md:sr-only">לטיפול</span>
            <ChevronLeft className="size-5 md:hidden ltr:rotate-180" aria-hidden="true" />
          </Link>
        </Button>
        {!pending ? (
          <Button
            variant="ghost"
            className="col-span-3 h-11 justify-start rounded-full"
            onClick={() =>
              start(async () => {
                const res = await snoozeHomeActionAction({ id });
                if (res.ok) {
                  notify.info("בסדר, נזכיר לך מחר.");
                  router.refresh();
                } else notify.error(res.error);
              })
            }
          >
            <BellRing aria-hidden="true" />
            תזכיר לי מחר
          </Button>
        ) : null}
      </div>
    </article>
  );
}
