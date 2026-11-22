import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { PageSection } from "@/components/shared/layout";
import { formatDate } from "@/components/shared/format";
import { Badge } from "@/components/ui/badge";
import { ImportPanel, ResolveButton, SnapshotViewer, SourceCheckPanel } from "@/components/features/admin/source-panels";
import { REVIEW_KIND_HE, he } from "@/components/features/admin/labels";
import { getSnapshot, listReviewItems, listSources } from "@/server/admin/sources";
import { getSourceCheckStatus } from "@/server/admin/source-check";
import { requireAdmin } from "@/server/session";

export const metadata = { title: "מקורות רשמיים" };
export const dynamic = "force-dynamic";

const MAX_TEXT = 300_000;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireAdmin();
  const actor = { userId: s.user.id, platformRole: s.user.role as string };
  const sp = await searchParams;
  const viewId = typeof sp.source === "string" && /^[0-9a-f-]{36}$/i.test(sp.source) ? sp.source : null;

  const [sources, review, snapshot] = await Promise.all([listSources(actor), listReviewItems(actor, "open"), viewId ? getSnapshot(actor, viewId).catch(() => null) : null]);
  const check = getSourceCheckStatus();

  return (
    <>
      <PageHeader title="מקורות רשמיים" description="הדפים הרשמיים ששמורים אצלנו, תור הסקירה ובדיקת שינויים." />

      <SourceCheckPanel initial={check} />
      <ImportPanel />

      {snapshot ? (
        <PageSection
          title={snapshot.source.title || "טקסט המקור"}
          description={`נשמר ב-${snapshot.source.fetchedAt ? formatDate(snapshot.source.fetchedAt) : "תאריך לא ידוע"}`}
          action={
            <Link href="/admin/sources" className="inline-flex min-h-12 items-center text-primary underline underline-offset-4">
              סגירה
            </Link>
          }
        >
          <a href={snapshot.source.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="break-all text-start text-sm text-primary underline underline-offset-4">
            {snapshot.source.url}
          </a>
          {snapshot.text === null ? (
            <p className="text-base text-muted-foreground">אין טקסט שמור למקור הזה.</p>
          ) : (
            <SnapshotViewer text={snapshot.text.length > MAX_TEXT ? snapshot.text.slice(0, MAX_TEXT) : snapshot.text} />
          )}
        </PageSection>
      ) : null}

      <PageSection title="תור סקירה" description="שינויים וחדשים מהייבוא ומבדיקות המקורות.">
        {review.length === 0 ? (
          <p className="rounded-xl bg-card p-4 text-base text-muted-foreground ring-1 ring-foreground/10">אין פריטים פתוחים. הכול טופל.</p>
        ) : (
          <ul className="flex flex-col gap-3" aria-label="פריטים פתוחים בתור הסקירה">
            {review.map((r) => {
              const code = typeof r.details.code === "string" ? r.details.code : null;
              const url = r.sourceUrl ?? (typeof r.details.url === "string" ? r.details.url : null);
              const fields = Array.isArray(r.details.changedFields) ? (r.details.changedFields as string[]) : null;
              return (
                <li key={r.id} className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 text-base">
                    <Badge className="bg-attention-soft text-attention">{he(REVIEW_KIND_HE, r.kind)}</Badge>{" "}
                    {code ? (
                      <Link href={`/admin/catalog/${code}`} className="font-medium text-primary underline underline-offset-4">
                        {code}
                      </Link>
                    ) : null}
                    {r.sourceTitle ? <span> {r.sourceTitle}</span> : null}
                    {url ? (
                      <div dir="ltr" className="break-all text-start text-sm text-muted-foreground">
                        {url}
                      </div>
                    ) : null}
                    {fields ? <div className="text-sm text-muted-foreground">שדות שהשתנו: {fields.join(", ")}</div> : null}
                    <div className="text-sm text-muted-foreground">{formatDate(r.createdAt)}</div>
                  </div>
                  <ResolveButton id={r.id} />
                </li>
              );
            })}
          </ul>
        )}
      </PageSection>

      <PageSection title="מקורות שמורים" description={`${sources.length} מקורות.`}>
        {sources.length === 0 ? (
          <p className="rounded-xl bg-card p-4 text-base text-muted-foreground ring-1 ring-foreground/10">עוד אין מקורות. אחרי ייבוא הקטלוג הם יופיעו כאן.</p>
        ) : (
          <div tabIndex={0} role="region" aria-label="טבלה, אפשר לגלול הצידה" className="relative overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full min-w-[48rem] text-start text-base">
              <caption className="sr-only">מקורות רשמיים</caption>
              <thead className="border-b text-sm text-muted-foreground">
                <tr>
                  <th scope="col" className="p-3 text-start font-medium">כותרת וכתובת</th>
                  <th scope="col" className="p-3 text-start font-medium">נשמר ב</th>
                  <th scope="col" className="p-3 text-start font-medium">טביעת אצבע</th>
                  <th scope="col" className="p-3 text-start font-medium">זכויות מקושרות</th>
                  <th scope="col" className="p-3 text-start font-medium"><span className="sr-only">טקסט</span></th>
                </tr>
              </thead>
              <tbody>
                {sources.map((x) => (
                  <tr key={x.id} className="border-b align-top last:border-0">
                    <td className="p-3">
                      <div className="font-medium">{x.title || "ללא כותרת"}</div>
                      <a href={x.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="break-all text-start text-sm text-primary underline underline-offset-4">
                        {x.url}
                      </a>
                      {x.snapshotChanged ? <div className="mt-1"><Badge className="bg-attention-soft text-attention">הדף השתנה מאז הייבוא</Badge></div> : null}
                    </td>
                    <td className="p-3">{x.fetchedAt ? formatDate(x.fetchedAt) : "לא ידוע"}</td>
                    <td className="p-3"><bdi className="font-mono text-xs">{x.contentSha256 ? x.contentSha256.slice(0, 10) : "-"}</bdi></td>
                    <td className="p-3 text-sm">
                      {x.entitlements.length === 0
                        ? "אין"
                        : x.entitlements.map((e, i) => (
                            <span key={e.code}>
                              {i > 0 ? ", " : ""}
                              <Link href={`/admin/catalog/${e.code}`} className="text-primary underline underline-offset-4">{e.nameHe}</Link>
                            </span>
                          ))}
                    </td>
                    <td className="p-3">
                      {x.hasText ? (
                        <Link href={`/admin/sources?source=${x.id}`} className="inline-flex min-h-12 items-center text-primary underline underline-offset-4">
                          הצגת הטקסט
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PageSection>
    </>
  );
}
