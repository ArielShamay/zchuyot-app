import { Bell } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { badgeCount } from "@/components/features/home/status-line";
import { countUnreadNotifications } from "@/server/dal";
import { requireSession } from "@/server/session";

/** Header bell with the unread count. Server component: rendered inside the (app) shell, so a session always exists. */
export async function NotificationBell({ className }: { className?: string } = {}) {
  const { tenant } = await requireSession();
  const unread = await countUnreadNotifications(tenant).catch(() => 0);
  const label = unread > 0 ? `התראות, ${unread > 9 ? "יש כמה" : unread} שלא נקראו` : "התראות";
  return (
    <Link
      href="/notifications"
      aria-label={label}
      data-testid="notification-bell"
      className={cn(
        "relative inline-flex size-12 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
    >
      <Bell className="size-6" aria-hidden="true" />
      {unread > 0 ? (
        <span
          aria-hidden="true"
          className="absolute end-1 top-1 flex min-w-5 items-center justify-center rounded-full bg-attention px-1.5 text-xs font-bold leading-5 text-background"
        >
          {badgeCount(unread)}
        </span>
      ) : null}
    </Link>
  );
}
