"use client";

import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/server/actions/notifications";

export type NotificationItem = {
  id: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  /** Pre-formatted on the server (dd.MM.yyyy). */
  dateLabel: string;
};

import { safeNext } from "@/lib/safe-next";

function safeLink(link: string | null): string | null {
  return link && safeNext(link, "") ? link : null;
}

export function NotificationList({ items }: { items: NotificationItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const unread = items.filter((i) => !i.read).length;

  function markRead(id: string, then?: string | null) {
    start(async () => {
      const r = await markNotificationReadAction(id);
      if (!r.ok) notify.error(r.error);
      if (then) router.push(then);
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {unread > 0 ? (
        <div>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await markAllNotificationsReadAction();
                if (r.ok) {
                  notify.saved("הכל סומן כנקרא ✓");
                  router.refresh();
                } else notify.error(r.error);
              })
            }
          >
            <CheckCheck aria-hidden="true" />
            סימון הכל כנקרא
          </Button>
        </div>
      ) : null}
      <ul className="divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10" data-testid="notification-list">
        {items.map((n) => {
          const href = safeLink(n.link);
          return (
            <li key={n.id} className={cn("flex flex-col gap-2 p-4", !n.read && "bg-accent/40")} data-unread={!n.read}>
              <div className="flex items-start gap-3">
                <span className={cn("mt-1 flex size-9 shrink-0 items-center justify-center rounded-full", n.read ? "bg-muted text-muted-foreground" : "surface-attention-soft text-attention-soft-foreground")}>
                  <Bell className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-semibold">
                    {n.title}
                    {!n.read ? <span className="sr-only"> (חדש)</span> : null}
                  </p>
                  {n.body ? <p className="text-base text-muted-foreground">{n.body}</p> : null}
                  <p className="mt-1 text-sm text-muted-foreground">{n.dateLabel}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 ps-12">
                {href ? (
                  <Button size="sm" disabled={pending} onClick={() => (n.read ? router.push(href) : markRead(n.id, href))}>
                    לפתיחה
                  </Button>
                ) : null}
                {!n.read ? (
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => markRead(n.id)}>
                    סימון כנקרא
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground">
        אפשר לבחור אילו התראות לקבל ובאילו שעות ב<Link href="/settings/notifications" className="underline underline-offset-4">הגדרות ההתראות</Link>.
      </p>
    </div>
  );
}
