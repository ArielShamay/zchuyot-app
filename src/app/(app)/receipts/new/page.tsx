import { PageHeader } from "@/components/shared/page-header";
import { loadReceiptFormData } from "@/components/features/receipts/data";
import { NewReceiptFlow } from "@/components/features/receipts/new-receipt-flow";
import { todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import { requireSession } from "@/server/session";

export const metadata = { title: "החזר חדש" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const { tenant } = await requireSession();
  const data = await loadReceiptFormData(tenant);
  return (
    <>
      <PageHeader title="החזר חדש" description="רישום בקשה להחזר: על מה, עבור מי, ספק, תאריך וסכום. צירוף קבלה לא חובה." />
      <NewReceiptFlow data={data} today={todayIso(new Date())} canWrite={canWrite(tenant)} />
    </>
  );
}
