import { PageHeader, PageSection } from "@/components/shared";
import { DangerSection, ExportSection } from "@/components/features/settings/data-panel";
import { ImportWizard } from "@/components/features/import/import-wizard";
import { todayIso } from "@/lib/engines";
import { listEntitlements, listFamilyMembers } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "הנתונים שלי" };

export default async function DataPage() {
  const { tenant } = await requireSession();
  const canWrite = tenant.role !== "helper_view";
  const [entitlements, members] = await Promise.all([
    canWrite ? listEntitlements({ status: ["published"], paymentModel: "claim_refund" }) : Promise.resolve([]),
    canWrite ? listFamilyMembers(tenant) : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHeader title="הנתונים שלי" description="הנתונים שלך שייכים לך: אפשר להוריד אותם, להביא נתונים קיימים, ולמחוק כשרוצים." />
      <ExportSection />
      <PageSection title="ייבוא מאקסל" description="יש לך כבר טבלה? מביאים אותה בכמה צעדים, עם בדיקה לפני שמירה.">
        {canWrite ? (
          <ImportWizard
            todayIso={todayIso(new Date())}
            entitlements={entitlements.map((e) => ({ id: e.id, name: e.nameHe }))}
            familyMembers={members.map((m) => ({ id: m.id, name: m.name }))}
          />
        ) : (
          <p className="text-base text-muted-foreground">יש לך הרשאת צפייה בלבד, ולכן אי אפשר לייבא נתונים.</p>
        )}
      </PageSection>
      <DangerSection isOwner={tenant.role === "owner"} />
    </>
  );
}
