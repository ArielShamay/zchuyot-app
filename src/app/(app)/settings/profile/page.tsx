import { PageHeader } from "@/components/shared";
import { ProfileForm } from "@/components/features/onboarding/profile-form";
import { loadProfileInitial } from "@/components/features/onboarding/load-profile";

import { requireSession } from "@/server/session";

export const metadata = { title: "הפרופיל שלי" };

export default async function Page() {
  const { tenant } = await requireSession();
  const profile = await loadProfileInitial(tenant);
  const readOnly = tenant.role === "helper_view";
  return (
    <>
      <PageHeader title="הפרופיל שלי" description="הפרטים האלה קובעים אילו זכויות מוצגות כרלוונטיות. אפשר לעדכן בכל זמן." />
      <div className="max-w-xl">
        {readOnly ? (
          <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-base">יש לך הרשאת צפייה בלבד, ולכן אי אפשר לשנות את הפרופיל.</p>
        ) : null}
        <ProfileForm initial={profile} submitLabel="שמירה" />
      </div>
    </>
  );
}
