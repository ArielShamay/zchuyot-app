import { PageHeader } from "@/components/shared";
import { SecurityPanel } from "@/components/features/settings/security-panel";
import { requireSession } from "@/server/session";

export const metadata = { title: "אבטחה" };

export default async function SecurityPage() {
  const { user, isDevAdmin } = await requireSession();
  return (
    <>
      <PageHeader title="אבטחה" description="סיסמה, מכשירים מחוברים ומחיקת חשבון." />
      <SecurityPanel email={user.email} canDeleteAccount={!isDevAdmin} />
    </>
  );
}
