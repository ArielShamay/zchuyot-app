import { PageHeader } from "@/components/shared";
import { SecurityPanel } from "@/components/features/settings/security-panel";
import { requireSession } from "@/server/session";
import { DEMO_ACCOUNT_LOCKED } from "@/server/demo";
import { isGoogleOnly } from "@/server/auth-mode";

export const metadata = { title: "אבטחה" };

export const dynamic = "force-dynamic";

export default async function SecurityPage() {
  const { user, isDevAdmin, isDemo } = await requireSession();
  return (
    <>
      <PageHeader title="אבטחה" description="סיסמה, מכשירים מחוברים ומחיקת חשבון." />
      {isDemo ? (
        // Shared demo account: password, sessions (other visitors) and deletion are locked (also refused server-side).
        <p role="note" className="rounded-[12px] bg-card p-4 text-base ring-1 ring-border">{DEMO_ACCOUNT_LOCKED}</p>
      ) : (
        <SecurityPanel email={user.email} canDeleteAccount={!isDevAdmin} googleOnly={isGoogleOnly()} />
      )}
    </>
  );
}
