"use client";

import { BellRing, CalendarClock, ListChecks, PackageCheck, Wallet, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ActionCard, notify } from "@/components/shared";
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
};

/** One "what needs me now" card with the gentle "תזכיר לי מחר" snooze. */
export function HomeActionCard({ id, kind, title, detail, link, attention }: Props) {
  const Icon = ICONS[kind] ?? BellRing;
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <ActionCard
      icon={<Icon />}
      title={title}
      detail={detail || undefined}
      tone={attention ? "attention" : "default"}
      primaryAction={{ label: "לטיפול", href: link }}
      onSnooze={
        pending
          ? undefined
          : () =>
              start(async () => {
                const res = await snoozeHomeActionAction({ id });
                if (res.ok) {
                  notify.info("בסדר, נזכיר לך מחר.");
                  router.refresh();
                } else notify.error(res.error);
              })
      }
    />
  );
}
