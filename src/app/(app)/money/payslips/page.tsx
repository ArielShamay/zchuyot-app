import { Banknote } from "lucide-react";
import { PayslipColumnsHelp } from "@/components/features/payslips/columns-help";
import { PayslipIntake } from "@/components/features/payslips/payslip-intake";
import { EmptyState, formatMonth, ListRow, Money, PageHeader, SectionList } from "@/components/shared";
import { listPayslipCodes, listPayslips } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "תלושים" };

export default async function Page() {
  const { tenant } = await requireSession();
  const [payslips, codes] = await Promise.all([listPayslips(tenant), listPayslipCodes()]);
  const canWrite = tenant.role !== "helper_view";
  return (
    <>
      <PageHeader title="תלושים" description="מעלים תלוש, בודקים את השורות, ומתאימים כל סכום להחזר או למענק." />
      <div className="flex flex-col gap-6">
        {canWrite ? <PayslipIntake codes={codes.map((c) => ({ code: c.code, label: c.labelHe }))} existingMonths={payslips.map((p) => p.month.slice(0, 7))} /> : null}
        <PayslipColumnsHelp />
        {payslips.length === 0 ? (
          <EmptyState icon={Banknote} title="עוד אין תלושים" description="אחרי שתוסיפו תלוש, יופיעו כאן החודשים שלו." />
        ) : (
          <SectionList title="התלושים שלי">
            {payslips.map((p) => (
              <ListRow
                key={p.id}
                icon={Banknote}
                title={formatMonth(p.month)}
                description={p.parsed ? "נקרא מקובץ" : "הוזן ידנית"}
                trailing={p.totalAgorot !== null ? <Money agorot={p.totalAgorot} /> : undefined}
                href={`/money/payslips/${p.id}`}
              />
            ))}
          </SectionList>
        )}
      </div>
    </>
  );
}
