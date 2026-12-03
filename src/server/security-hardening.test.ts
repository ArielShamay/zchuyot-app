import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { platformRoles } from "@/lib/auth-access";
import { addMember, makeHousehold, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import { createInvitation, getPublishedEntitlementByCode } from "@/server/dal";
import { exportHouseholdData } from "@/server/dal/export";
import { bump, isLimited, resetLimit, REAUTH_LIMIT } from "@/server/rate-limit";

let t: TestDb;
let cat: Awaited<ReturnType<typeof seedCatalogFixture>>;

beforeAll(async () => {
  t = await setupTestDb();
  cat = await seedCatalogFixture(t.db);
}, 60_000);
afterAll(async () => {
  await t.close();
});

describe("shared rate limiter (re-auth lockout, invitation cap)", () => {
  it("locks after the limit inside the window, and a reset clears it", async () => {
    const key = "reauth:test-user";
    const now = Date.now();
    for (let i = 0; i < REAUTH_LIMIT.max - 1; i++) await bump(key, REAUTH_LIMIT.windowMs, now);
    expect(await isLimited(key, REAUTH_LIMIT.max, REAUTH_LIMIT.windowMs, now)).toBe(false);
    await bump(key, REAUTH_LIMIT.windowMs, now);
    expect(await isLimited(key, REAUTH_LIMIT.max, REAUTH_LIMIT.windowMs, now)).toBe(true);
    // a new window starts after windowMs
    expect(await isLimited(key, REAUTH_LIMIT.max, REAUTH_LIMIT.windowMs, now + REAUTH_LIMIT.windowMs + 1)).toBe(false);
    await resetLimit(key);
    expect(await isLimited(key, REAUTH_LIMIT.max, REAUTH_LIMIT.windowMs, now)).toBe(false);
  });
});

describe("export", () => {
  it("a view-only helper gets no audit log; nested ocrRaw / storageKey never leave", async () => {
    const owner = await makeHousehold(t.db);
    const viewer = await addMember(t.db, owner.householdId, "helper_view");
    await createInvitation(owner, { email: "invitee@example.com", role: "helper_view" });
    await t.db.insert(schema.auditLog).values({
      householdId: owner.householdId,
      actorUserId: owner.userId,
      action: "update",
      entityType: "expense",
      entityId: owner.householdId,
      before: { ocrRaw: { secret: 1 }, nested: { storageKey: "k" } },
      after: null,
    } as never);

    const asOwner = await exportHouseholdData(owner);
    const json = JSON.stringify(asOwner.tables.auditLog);
    expect(asOwner.tables.auditLog.length).toBeGreaterThan(0);
    expect(json).not.toContain("ocrRaw");
    expect(json).not.toContain("storageKey");

    const asViewer = await exportHouseholdData(viewer);
    expect(asViewer.tables.auditLog).toEqual([]);
    expect(JSON.stringify(asViewer.tables)).not.toContain("invitee@example.com");
  });
});

describe("catalog", () => {
  it("unpublished entitlements are not served outside the admin area", async () => {
    const code = cat.therapy.code;
    expect(await getPublishedEntitlementByCode(code)).not.toBeNull();
    await t.db.update(schema.entitlements).set({ status: "draft" } as never).where(eq(schema.entitlements.id, cat.therapy.id));
    expect(await getPublishedEntitlementByCode(code)).toBeNull();
    await t.db.update(schema.entitlements).set({ status: "published" } as never).where(eq(schema.entitlements.id, cat.therapy.id));
  });
});

describe("platform admin role", () => {
  it("cannot impersonate, set passwords or delete users through the auth API", () => {
    const statements = (platformRoles.admin as unknown as { statements: Record<string, string[]> }).statements;
    expect(statements.user).toEqual(expect.arrayContaining(["list", "set-role", "ban"]));
    for (const p of ["impersonate", "set-password", "delete", "create", "update"]) expect(statements.user).not.toContain(p);
  });
});
