import fs from "node:fs";
import path from "node:path";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { resolveReviewItem } from "@/server/dal/catalog";
import { notFound } from "@/server/dal/errors";
import { assertEditor, type PlatformActor } from "./guards";
import { appendAdminAudit } from "./audit";

export const sourcesDir = () => process.env.ZCHUYOT_SOURCES_DIR ?? path.join(process.cwd(), "catalog", "sources");

type ManifestEntry = { url: string; final_url?: string | null; content_sha256?: string | null; fetched_at?: string; error?: string; last_error?: string };

export function readManifest(): ManifestEntry[] {
  try {
    return JSON.parse(fs.readFileSync(path.join(sourcesDir(), "manifest.json"), "utf8")) as ManifestEntry[];
  } catch {
    return [];
  }
}

/** Reads a snapshot text file; refuses anything that resolves outside catalog/sources. */
export function readSnapshotText(textPath: string | null | undefined): string | null {
  if (!textPath) return null;
  const root = path.resolve(/*turbopackIgnore: true*/ sourcesDir());
  const full = path.resolve(/*turbopackIgnore: true*/ root, textPath);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  try {
    return fs.readFileSync(full, "utf8");
  } catch {
    return null;
  }
}

export type SourceRow = {
  id: string;
  url: string;
  title: string | null;
  type: string | null;
  fetchedAt: Date | null;
  contentSha256: string | null;
  hasText: boolean;
  /** The saved snapshot (manifest) is newer than what the catalog was imported from. */
  snapshotChanged: boolean;
  entitlements: { code: string; nameHe: string }[];
};

export async function listSources(actor: PlatformActor): Promise<SourceRow[]> {
  assertEditor(actor);
  const sources = await db.select().from(schema.officialSources).orderBy(desc(schema.officialSources.fetchedAt));
  const links = await db
    .select({ sourceId: schema.sourceCitations.sourceId, code: schema.entitlements.code, nameHe: schema.entitlements.nameHe })
    .from(schema.entitlementCitations)
    .innerJoin(schema.sourceCitations, eq(schema.sourceCitations.id, schema.entitlementCitations.citationId))
    .innerJoin(schema.entitlements, eq(schema.entitlements.id, schema.entitlementCitations.entitlementId));
  const bySource = new Map<string, Map<string, string>>();
  for (const l of links) {
    if (!bySource.has(l.sourceId)) bySource.set(l.sourceId, new Map());
    bySource.get(l.sourceId)!.set(l.code, l.nameHe);
  }
  const manifest = new Map<string, ManifestEntry>();
  for (const m of readManifest()) {
    manifest.set(m.url, m);
    if (m.final_url) manifest.set(m.final_url, m);
  }
  return sources.map((s) => {
    const m = manifest.get(s.url);
    return {
      id: s.id,
      url: s.url,
      title: s.title,
      type: s.type,
      fetchedAt: s.fetchedAt,
      contentSha256: s.contentSha256,
      hasText: !!s.textPath,
      snapshotChanged: !!(m?.content_sha256 && s.contentSha256 && m.content_sha256 !== s.contentSha256),
      entitlements: [...(bySource.get(s.id) ?? new Map<string, string>())].map(([code, nameHe]) => ({ code, nameHe })),
    };
  });
}

export async function getSource(actor: PlatformActor, id: string) {
  assertEditor(actor);
  const [s] = await db.select().from(schema.officialSources).where(eq(schema.officialSources.id, id)).limit(1);
  return s ?? null;
}

export async function getSnapshot(actor: PlatformActor, id: string) {
  const s = await getSource(actor, id);
  if (!s) throw notFound("המקור");
  return { source: s, text: readSnapshotText(s.textPath) };
}

export async function listOfficialSourceChoices(actor: PlatformActor) {
  assertEditor(actor);
  return db
    .select({ id: schema.officialSources.id, url: schema.officialSources.url, title: schema.officialSources.title })
    .from(schema.officialSources)
    .where(inArray(schema.officialSources.type, ["html", "pdf"]))
    .orderBy(schema.officialSources.title);
}

export type ReviewItemView = {
  id: string;
  kind: "changed" | "new" | "missing";
  createdAt: Date;
  details: Record<string, unknown>;
  sourceUrl: string | null;
  sourceTitle: string | null;
};

export async function listReviewItems(actor: PlatformActor, status: "open" | "resolved" = "open"): Promise<ReviewItemView[]> {
  assertEditor(actor);
  const rows = await db
    .select({
      id: schema.catalogReviewQueue.id,
      kind: schema.catalogReviewQueue.kind,
      createdAt: schema.catalogReviewQueue.createdAt,
      details: schema.catalogReviewQueue.details,
      sourceUrl: schema.officialSources.url,
      sourceTitle: schema.officialSources.title,
    })
    .from(schema.catalogReviewQueue)
    .leftJoin(schema.officialSources, eq(schema.officialSources.id, schema.catalogReviewQueue.sourceId))
    .where(eq(schema.catalogReviewQueue.status, status))
    .orderBy(desc(schema.catalogReviewQueue.createdAt))
    .limit(300);
  return rows;
}

export async function resolveReview(actor: PlatformActor, id: string) {
  const row = await resolveReviewItem(actor, id);
  await appendAdminAudit({ actorUserId: actor.userId, actorRole: actor.platformRole, action: "review.resolve", entityType: "review_item", entityId: id, before: { status: "open" }, after: { status: "resolved", kind: row.kind } });
  return row;
}
