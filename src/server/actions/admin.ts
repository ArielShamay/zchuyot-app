"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { CATALOG_STATUSES } from "@/db/schema/domain-enums";
import { runAction } from "@/server/dal/errors";
import { appendAdminAudit } from "@/server/admin/audit";
import { addRateVersion, closeRateVersion, markVerified, setEntitlementStatus, updateEntitlementContent } from "@/server/admin/catalog-admin";
import { resolveReview } from "@/server/admin/sources";
import { getSourceCheckStatus, readLogTail, startSourceCheck, type CheckStatus } from "@/server/admin/source-check";
import { changeUserRole, setUserBan } from "@/server/admin/users";
import { formatImportReport, importCatalog, type ImportReport } from "@/server/services/catalog-import";
import { requireAdmin } from "@/server/session";

/** Every action: authenticate (admin | content_editor, redirects otherwise), then the module re-checks the platform role. */
async function actor() {
  const s = await requireAdmin();
  return { userId: s.user.id, platformRole: s.user.role as string };
}

const codeSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const idSchema = z.string().uuid();

function bad<T>(): ActionResult<T> {
  return fail("הנתונים שנשלחו לא תקינים. אפשר לרענן את העמוד ולנסות שוב.");
}

// ------------------------------------------------------------------ catalog

export async function saveEntitlementAction(code: string, input: unknown): Promise<ActionResult<{ changed: string[] }>> {
  if (!codeSchema.safeParse(code).success) return bad();
  return runAction(async () => {
    const a = await actor();
    const r = await updateEntitlementContent(a, code, input);
    revalidatePath("/admin/catalog");
    revalidatePath(`/admin/catalog/${code}`);
    return ok({ changed: r.changed });
  });
}

export async function addRateAction(code: string, input: unknown): Promise<ActionResult> {
  if (!codeSchema.safeParse(code).success) return bad();
  return runAction(async () => {
    await addRateVersion(await actor(), code, input);
    revalidatePath(`/admin/catalog/${code}`);
    return ok();
  });
}

export async function closeRateAction(code: string, rateId: string, validTo: string): Promise<ActionResult> {
  if (!codeSchema.safeParse(code).success || !idSchema.safeParse(rateId).success) return bad();
  return runAction(async () => {
    await closeRateVersion(await actor(), code, rateId, validTo);
    revalidatePath(`/admin/catalog/${code}`);
    return ok();
  });
}

export async function setVerifiedAction(code: string, verified: boolean): Promise<ActionResult> {
  if (!codeSchema.safeParse(code).success) return bad();
  return runAction(async () => {
    await markVerified(await actor(), code, verified === true);
    revalidatePath("/admin/catalog");
    revalidatePath(`/admin/catalog/${code}`);
    return ok();
  });
}

export async function setStatusAction(code: string, status: string): Promise<ActionResult> {
  const st = z.enum(CATALOG_STATUSES).safeParse(status);
  if (!codeSchema.safeParse(code).success || !st.success) return bad();
  return runAction(async () => {
    await setEntitlementStatus(await actor(), code, st.data);
    revalidatePath("/admin/catalog");
    revalidatePath(`/admin/catalog/${code}`);
    return ok();
  });
}

// ------------------------------------------------------------------ sources

export async function resolveReviewAction(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return bad();
  return runAction(async () => {
    await resolveReview(await actor(), id);
    revalidatePath("/admin/sources");
    revalidatePath("/admin");
    return ok();
  });
}

export async function startSourceCheckAction(): Promise<ActionResult<CheckStatus>> {
  return runAction(async () => {
    const st = await startSourceCheck(await actor());
    return ok(st);
  });
}

export async function getSourceCheckStatusAction(): Promise<ActionResult<{ status: CheckStatus; log: string }>> {
  return runAction(async () => {
    await actor();
    const status = getSourceCheckStatus();
    if (status.state !== "running" && status.finishedAt) {
      revalidatePath("/admin/sources");
      revalidatePath("/admin");
    }
    return ok({ status, log: readLogTail(status.logFile, 40) });
  });
}

let importing = false;

export async function runCatalogImportAction(): Promise<ActionResult<{ report: ImportReport; text: string }>> {
  return runAction(async () => {
    const a = await actor();
    if (importing) return fail("ייבוא כבר רץ כרגע. אפשר לחכות שיסתיים.");
    importing = true;
    try {
      const report = await importCatalog();
      await appendAdminAudit({
        actorUserId: a.userId,
        actorRole: a.platformRole,
        action: "catalog.import",
        entityType: "catalog",
        entityId: null,
        after: { entitlements: report.entitlements, rates: report.rates, reviewQueued: report.reviewQueued, errors: report.errors.slice(0, 10) },
      });
      revalidatePath("/admin", "layout");
      return ok({ report, text: formatImportReport(report) });
    } finally {
      importing = false;
    }
  });
}

// ------------------------------------------------------------------ users (admin only; the module enforces it)

export async function changeRoleAction(userId: string, role: string): Promise<ActionResult> {
  if (typeof userId !== "string" || userId.length === 0 || typeof role !== "string") return bad();
  return runAction(async () => {
    await changeUserRole(await actor(), userId, role);
    revalidatePath("/admin/users");
    return ok();
  });
}

export async function setBanAction(userId: string, banned: boolean, reason?: string): Promise<ActionResult> {
  if (typeof userId !== "string" || userId.length === 0) return bad();
  return runAction(async () => {
    await setUserBan(await actor(), userId, banned === true, typeof reason === "string" ? reason.slice(0, 200) : undefined);
    revalidatePath("/admin/users");
    return ok();
  });
}
