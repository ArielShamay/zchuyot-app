import { Stethoscope } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState, ListRow, SectionList } from "@/components/shared";
import { PageHeader } from "@/components/shared/page-header";
import { loadReceiptFormData } from "@/components/features/receipts/data";
import { providerKindLabel } from "@/components/features/receipts/labels";
import { AddProviderButton } from "@/components/features/providers/provider-dialogs";
import { canWrite } from "@/lib/tenant";
import { listProviders } from "@/server/dal/providers";
import { requireSession } from "@/server/session";

export const metadata = { title: "ספקים" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const showHidden = sp.all === "1";
  const { tenant } = await requireSession();
  const [all, form] = await Promise.all([listProviders(tenant), loadReceiptFormData(tenant)]);
  const active = all.filter((p) => p.isActive);
  const hidden = all.filter((p) => !p.isActive);
  const write = canWrite(tenant);

  const row = (p: (typeof all)[number]) => (
    <ListRow
      key={p.id}
      href={`/providers/${p.id}`}
      title={p.name}
      description={[providerKindLabel(p.kind), p.subcategory].filter(Boolean).join(" · ")}
      trailing={p.isActive ? undefined : <span className="rounded-full bg-muted px-3 py-0.5 text-sm font-semibold text-foreground ring-1 ring-border">מוסתר</span>}
    />
  );

  return (
    <>
      <PageHeader
        title="ספקים"
        description="המטפלים, הצהרונים והספקים שמהם יש לך קבלות, וההתחייבויות שקיבלת."
        actions={write ? <AddProviderButton entitlements={form.entitlements} /> : null}
      />
      {all.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          title="עוד לא הוספת ספקים"
          description="ספק נוסף אוטומטית כשמוסיפים קבלה, ואפשר גם להוסיף אותו כאן מראש."
        />
      ) : (
        <div className="flex flex-col gap-6">
          {active.length > 0 ? <SectionList title="ספקים פעילים">{active.map(row)}</SectionList> : null}
          {hidden.length > 0 ? (
            showHidden ? (
              <SectionList title="ספקים מוסתרים">{hidden.map(row)}</SectionList>
            ) : (
              <Button asChild variant="ghost" size="lg" className="w-fit">
                <Link href="/providers?all=1">הצגת ספקים מוסתרים ({hidden.length})</Link>
              </Button>
            )
          ) : null}
        </div>
      )}
    </>
  );
}
