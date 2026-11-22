import { loadRightsItems } from "@/components/features/rights/data";
import { RightsExplorer } from "@/components/features/rights/rights-explorer";
import { EmptyState, PageHeader } from "@/components/shared";
import { requireSession } from "@/server/session";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "זכויות" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; area?: string }> }) {
  const sp = await searchParams;
  const { tenant } = await requireSession();
  const items = await loadRightsItems(tenant);
  return (
    <>
      <PageHeader
        title="מפת הזכויות"
        description="הזכויות מתוך אתר אגף השיקום, מסודרות לפי מה שכבר מנוצל ומה שכנראה מתאים לך. זו הערכה לפי הפרופיל שלך, ויש לאמת מול האגף."
        actions={
          <Button asChild variant="secondary">
            <Link href="/settings/profile">עדכון הפרופיל</Link>
          </Button>
        }
      />
      {items.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="הקטלוג עדיין ריק" description="כשיתווספו זכויות מהאתר הרשמי הן יופיעו כאן." />
      ) : (
        <RightsExplorer items={items} initialQ={(sp.q ?? "").slice(0, 100)} initialArea={sp.area ?? "all"} />
      )}
    </>
  );
}
