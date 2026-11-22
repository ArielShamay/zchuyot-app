import { BookOpen, FileSearch, Users } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { PageSection } from "@/components/shared/layout";
import { StatCard } from "@/components/shared/cards";
import { Button } from "@/components/ui/button";
import { AREA_HE, PAYMENT_MODEL_HE, STATUS_HE, he } from "@/components/features/admin/labels";
import { getCatalogStats } from "@/server/admin/catalog-admin";
import { getSourceCheckStatus } from "@/server/admin/source-check";
import { getUserAggregates } from "@/server/admin/users";
import { requireAdmin } from "@/server/session";

export const metadata = { title: "ניהול" };
export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" });

function Breakdown({ title, data, labels }: { title: string; data: Record<string, number>; labels: Record<string, string> }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h3 className="mb-2 text-base font-semibold">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-base text-muted-foreground">אין נתונים.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-base">
          {entries.map(([k, n]) => (
            <li key={k} className="flex justify-between gap-2">
              <span>{he(labels, k)}</span>
              <span className="font-medium">{n}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function Page() {
  const s = await requireAdmin();
  const actor = { userId: s.user.id, platformRole: s.user.role as string };
  const [stats, users] = await Promise.all([getCatalogStats(actor), getUserAggregates(actor)]);
  const check = getSourceCheckStatus();
  const checked = check.finishedAt ?? null;
  return (
    <>
      <PageHeader title="ניהול" description="סקירה כללית למנהלי המערכת." />
      <div role="note" className="mb-6 rounded-lg border border-attention/40 bg-attention-soft p-3 text-base font-medium text-attention">
        מותר להזין רק מידע ממקור רשמי
      </div>

      <PageSection title="הקטלוג">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="זכויות בקטלוג" value={stats.total} href="/admin/catalog" icon={BookOpen} />
          <StatCard label="עם סכומים רשמיים" value={`${stats.withAmountsPercent}%`} hint={`${stats.withAmounts} מתוך ${stats.total}`} />
          <StatCard label="לא מאומתות" value={stats.unverified} tone={stats.unverified > 0 ? "attention" : "success"} href="/admin/catalog?verified=no" />
          <StatCard label="פריטים פתוחים בתור הסקירה" value={stats.openReview} tone={stats.openReview > 0 ? "attention" : "success"} href="/admin/sources" icon={FileSearch} />
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Breakdown title="לפי תחום" data={stats.byArea} labels={AREA_HE} />
          <Breakdown title="לפי מודל תשלום" data={stats.byPaymentModel} labels={PAYMENT_MODEL_HE} />
          <Breakdown title="לפי סטטוס" data={stats.byStatus} labels={STATUS_HE} />
        </div>
      </PageSection>

      <PageSection title="בדיקת מקורות אחרונה">
        <div className="rounded-xl bg-card p-4 text-base ring-1 ring-foreground/10" data-testid="last-check">
          {check.state === "running" ? (
            <p>בדיקה רצה כרגע.</p>
          ) : checked ? (
            <p>
              הורצה ב-{fmt(checked)}. {check.state === "failed" ? "הבדיקה הסתיימה בשגיאה." : check.changedUrls.length === 0 ? "לא זוהו שינויים." : `זוהו ${check.changedUrls.length} דפים ששונו.`}
            </p>
          ) : (
            <p className="text-muted-foreground">עוד לא הורצה בדיקה.</p>
          )}
        </div>
      </PageSection>

      <PageSection title="משתמשים" description="נתונים מצטברים בלבד.">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="משתמשים רשומים" value={users.total} icon={Users} />
          <StatCard label="עורכי תוכן ומנהלים" value={(users.byRole.admin ?? 0) + (users.byRole.content_editor ?? 0)} />
          <StatCard label="חסומים" value={users.banned} />
        </div>
      </PageSection>

      <PageSection title="קישורים מהירים">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary"><Link href="/admin/catalog">קטלוג זכויות</Link></Button>
          <Button asChild variant="secondary"><Link href="/admin/sources">מקורות רשמיים</Link></Button>
          {s.user.role === "admin" ? <Button asChild variant="secondary"><Link href="/admin/users">משתמשים</Link></Button> : null}
        </div>
      </PageSection>
    </>
  );
}
