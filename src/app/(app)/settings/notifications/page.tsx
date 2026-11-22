import { PageHeader } from "@/components/shared";
import { NotificationSettingsForm } from "@/components/features/settings/notification-settings-form";
import { getNotificationPrefs } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "התראות" };

export default async function NotificationSettingsPage() {
  const { tenant, user } = await requireSession();
  const prefs = await getNotificationPrefs(tenant);
  return (
    <>
      <PageHeader title="התראות" description="בוחרים מה נשלח, איפה ומתי. הכל אפשר לשנות בכל רגע." />
      <NotificationSettingsForm
        email={user.email}
        initial={{
          channels: prefs.channels,
          quietHoursStart: prefs.quietHoursStart,
          quietHoursEnd: prefs.quietHoursEnd,
          submissionDay: prefs.submissionDay,
          mutedKinds: prefs.mutedKinds,
        }}
      />
    </>
  );
}
