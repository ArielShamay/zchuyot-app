import { BellOff } from "lucide-react";
import { EmptyState, PageHeader, formatDate } from "@/components/shared";
import { NotificationList } from "@/components/features/notifications/notification-list";
import { listNotifications } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "התראות" };

export default async function NotificationsPage() {
  const { tenant } = await requireSession();
  const rows = await listNotifications(tenant, { limit: 100 });
  const items = rows.map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    link: n.link,
    read: n.readAt !== null,
    dateLabel: formatDate(n.createdAt),
  }));
  return (
    <>
      <PageHeader title="התראות" description="עדכונים שנשלחו אליך. אין כאן לחץ: כל דבר אפשר לפתוח עכשיו או אחר כך." />
      {items.length === 0 ? (
        <EmptyState icon={BellOff} title="אין התראות חדשות" description="כשיהיה משהו שכדאי לדעת, נציג אותו כאן." />
      ) : (
        <NotificationList items={items} />
      )}
    </>
  );
}
