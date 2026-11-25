import { CircleCheck, ScrollText } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/shared";
import { BasketCard } from "@/components/features/submissions/basket-card";
import { Button } from "@/components/ui/button";
import { todayIso } from "@/lib/engines";
import { requireSession } from "@/server/session";
import { loadBaskets } from "./load-baskets";

export const metadata = { title: "מחכה להגשה" };
export const dynamic = "force-dynamic";

export default async function SubmissionsPage() {
  const { tenant } = await requireSession();
  const baskets = await loadBaskets(tenant);
  const today = todayIso(new Date());

  return (
    <>
      <PageHeader
        title="מחכה להגשה"
        description="מה שרשמת ועוד לא הוגש, מסודר לפי ספק וחודש. כבר הגשת באתר? אפשר ללחוץ ״הגשתי״, או לשנות את הסטטוס ב״מה עשיתי״."
        actions={
          <Button asChild variant="outline">
            <Link href="/claims">
              <ScrollText aria-hidden="true" />
              כל הבקשות
            </Link>
          </Button>
        }
      />
      {baskets.length === 0 ? (
        <EmptyState
          icon={CircleCheck}
          title="אין קבלות שממתינות להגשה ✓"
          description="כשתוסיפו קבלה חדשה, היא תחכה כאן לסל של החודש."
          action={
            <Button asChild size="lg">
              <Link href="/receipts/new">הוספת קבלה</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {baskets.map((b) => (
            <BasketCard key={b.key} basket={b} today={today} />
          ))}
        </div>
      )}
    </>
  );
}
