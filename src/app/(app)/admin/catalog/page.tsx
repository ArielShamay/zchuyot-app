import { PageHeader } from "@/components/shared";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AREA_HE, PAYMENT_MODEL_HE, STATUS_HE, he } from "@/components/features/admin/labels";
import { NativeSelect, OfficialOnlyBanner } from "@/components/features/admin/ui";
import { listAdminEntitlements, type AdminEntitlementFilters } from "@/server/admin/catalog-admin";
import { requireAdmin } from "@/server/session";

export const metadata = { title: "קטלוג זכויות" };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await requireAdmin();
  const sp = await searchParams;
  const yn = (v?: string) => (v === "yes" || v === "no" ? v : undefined);
  const filters: AdminEntitlementFilters = {
    q: one(sp.q),
    area: one(sp.area),
    paymentModel: one(sp.paymentModel),
    status: one(sp.status),
    verified: yn(one(sp.verified)),
    hasAmounts: yn(one(sp.hasAmounts)),
  };
  const rows = await listAdminEntitlements({ userId: s.user.id, platformRole: s.user.role }, filters);
  return (
    <>
      <PageHeader title="קטלוג זכויות" description="כל הזכויות במערכת: חיפוש, סינון ועריכה." />
      <OfficialOnlyBanner />
      <form method="get" className="mb-6 grid gap-3 rounded-[12px] bg-card p-4 ring-1 ring-border sm:grid-cols-2 lg:grid-cols-3" aria-label="סינון הקטלוג">
        <label className="flex flex-col gap-1 text-base sm:col-span-2 lg:col-span-3">
          חיפוש
          <Input type="search" name="q" defaultValue={filters.q ?? ""} placeholder="שם, קוד או תקציר" />
        </label>
        <label className="flex flex-col gap-1 text-base">
          תחום
          <NativeSelect name="area" defaultValue={filters.area ?? ""}>
            <option value="">הכול</option>
            {Object.entries(AREA_HE).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-base">
          מודל תשלום
          <NativeSelect name="paymentModel" defaultValue={filters.paymentModel ?? ""}>
            <option value="">הכול</option>
            {Object.entries(PAYMENT_MODEL_HE).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-base">
          סטטוס
          <NativeSelect name="status" defaultValue={filters.status ?? ""}>
            <option value="">הכול</option>
            {Object.entries(STATUS_HE).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-base">
          אימות
          <NativeSelect name="verified" defaultValue={filters.verified ?? ""}>
            <option value="">הכול</option>
            <option value="yes">מאומת</option>
            <option value="no">לא מאומת</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-base">
          סכומים
          <NativeSelect name="hasAmounts" defaultValue={filters.hasAmounts ?? ""}>
            <option value="">הכול</option>
            <option value="yes">יש סכומים</option>
            <option value="no">אין סכומים</option>
          </NativeSelect>
        </label>
        <div className="flex items-end gap-2">
          <Button type="submit">סינון</Button>
          <Button asChild variant="ghost">
            <Link href="/admin/catalog">ניקוי</Link>
          </Button>
        </div>
      </form>

      <p className="mb-2 text-base text-muted-foreground" role="status">
        {rows.length} זכויות
      </p>
      {rows.length === 0 ? (
        <p className="rounded-[12px] bg-card p-6 text-base text-muted-foreground ring-1 ring-border">לא נמצאו זכויות לפי הסינון. אפשר לנקות את הסינון או לייבא את הקטלוג מדף המקורות.</p>
      ) : (
        <div tabIndex={0} role="region" aria-label="טבלה, אפשר לגלול הצידה" className="relative overflow-x-auto rounded-[12px] bg-card ring-1 ring-border">
          <table className="w-full min-w-[44rem] text-start text-base">
            <caption className="sr-only">טבלת זכויות</caption>
            <thead className="bg-muted text-[13px] text-muted-foreground">
              <tr>
                <th scope="col" className="p-3 text-start font-semibold">זכות</th>
                <th scope="col" className="p-3 text-start font-semibold">תחום</th>
                <th scope="col" className="p-3 text-start font-semibold">מודל תשלום</th>
                <th scope="col" className="p-3 text-start font-semibold">סכומים</th>
                <th scope="col" className="p-3 text-start font-semibold">סטטוס</th>
                <th scope="col" className="p-3 text-start font-semibold">אימות</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="p-3">
                    <Link href={`/admin/catalog/${e.code}`} className="inline-flex min-h-12 items-center font-medium text-primary underline underline-offset-4">
                      {e.nameHe}
                    </Link>
                    <bdi className="block text-sm text-muted-foreground">{e.code}</bdi>
                  </td>
                  <td className="p-3">{he(AREA_HE, e.area)}</td>
                  <td className="p-3">{he(PAYMENT_MODEL_HE, e.paymentModel)}</td>
                  <td className="p-3">{e.amountsCount > 0 ? `${e.amountsCount} מתוך ${e.ratesCount}` : "אין סכומים"}</td>
                  <td className="p-3"><Badge variant={e.status === "published" ? "default" : "secondary"}>{he(STATUS_HE, e.status)}</Badge></td>
                  <td className="p-3">
                    {e.verified ? <Badge variant="outline">מאומת</Badge> : <Badge className="bg-attention-soft text-attention-soft-foreground">לא מאומת</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
