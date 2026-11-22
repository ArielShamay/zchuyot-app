import { FolderLock, SearchX } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, plurals, pluralize, SectionList } from "@/components/shared";
import { PageHeader } from "@/components/shared/page-header";
import { DocumentRow, type DocumentItem } from "@/components/features/documents/document-row";
import { DocumentUploadButton } from "@/components/features/documents/document-upload";
import { NativeSelect } from "@/components/features/receipts/inputs";
import { DOCUMENT_KIND_OPTIONS, ENTITY_TYPE_LABELS, documentKindLabel, entityHref } from "@/components/features/receipts/labels";
import { canWrite } from "@/lib/tenant";
import { listDocuments } from "@/server/dal/documents";
import { listProviders } from "@/server/dal/providers";
import { requireSession } from "@/server/session";

export const metadata = { title: "מסמכים" };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const { tenant } = await requireSession();
  const kind = DOCUMENT_KIND_OPTIONS.find((o) => o.value === one(sp.kind))?.value;
  const q = one(sp.q).trim().toLowerCase();

  const [docs, providers] = await Promise.all([listDocuments(tenant, { kind, limit: 1000 }), listProviders(tenant)]);
  const providerName = new Map(providers.map((p) => [p.id, p.name]));

  const items: DocumentItem[] = docs
    .map((d) => ({
      id: d.id,
      kind: d.kind,
      mime: d.mime,
      size: d.size,
      name: d.originalName,
      createdAt: d.createdAt.toISOString().slice(0, 10),
      link:
        d.entityType && d.entityId
          ? {
              label: d.entityType === "provider" ? (providerName.get(d.entityId) ?? "ספק") : (ENTITY_TYPE_LABELS[d.entityType] ?? "פריט"),
              href: entityHref(d.entityType, d.entityId),
            }
          : null,
    }))
    .filter((d) => !q || `${d.name ?? ""} ${documentKindLabel(d.kind)} ${d.link?.label ?? ""}`.toLowerCase().includes(q));

  const write = canWrite(tenant);
  const filtered = Boolean(kind || q);
  const groups = DOCUMENT_KIND_OPTIONS.map((o) => ({ ...o, items: items.filter((d) => d.kind === o.value) })).filter((g) => g.items.length > 0);

  return (
    <>
      <PageHeader
        title="מסמכים"
        description="הכספת של המשפחה: קבלות, אישורים, מכתבים וטפסים, מוצפנים ובמקום אחד."
        actions={write ? <DocumentUploadButton providers={providers.map((p) => ({ id: p.id, name: p.name }))} /> : null}
      />

      <form method="get" role="search" aria-label="סינון וחיפוש מסמכים" className="mb-6 grid grid-cols-1 gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="d-q" className="text-base font-medium">
            חיפוש
          </label>
          <Input id="d-q" name="q" type="search" defaultValue={one(sp.q)} placeholder="שם קובץ, סוג, שיוך…" autoComplete="off" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="d-kind" className="text-base font-medium">
            סוג
          </label>
          <NativeSelect id="d-kind" name="kind" defaultValue={kind ?? ""}>
            <option value="">כל הסוגים</option>
            {DOCUMENT_KIND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="lg">
            הצגה
          </Button>
          {filtered ? (
            <Button asChild variant="ghost" size="lg">
              <Link href="/documents">ניקוי</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {items.length === 0 ? (
        filtered ? (
          <EmptyState icon={SearchX} title="לא מצאנו מסמכים שמתאימים" description="אפשר לשנות את החיפוש או לנקות את הסינון." />
        ) : (
          <EmptyState
            icon={FolderLock}
            title="הכספת עוד ריקה"
            description="אפשר להעלות כאן אישורים, מכתבים וטפסים. קבלות שמוסיפים נשמרות כאן אוטומטית."
            action={write ? <DocumentUploadButton providers={providers.map((p) => ({ id: p.id, name: p.name }))} label="העלאת המסמך הראשון" /> : undefined}
          />
        )
      ) : (
        <div className="flex flex-col gap-6">
          <p role="status" className="text-base text-muted-foreground">
            {pluralize(items.length, plurals.documents)}
          </p>
          {groups.map((g) => (
            <SectionList key={g.value} title={g.label} description={pluralize(g.items.length, plurals.documents)}>
              {g.items.map((d) => (
                <DocumentRow key={d.id} doc={d} canWrite={write} />
              ))}
            </SectionList>
          ))}
        </div>
      )}
    </>
  );
}
