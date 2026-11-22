import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { addMember, makeHousehold, makeUser, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import * as dal from "./index";
import { exportHouseholdData } from "./export";
import { deleteAccount, deleteHousehold, discardPristineHouseholds } from "./household-delete";

let t: TestDb;
let A: TenantContext;
let B: TenantContext;

beforeAll(async () => {
  t = await setupTestDb();
  A = await makeHousehold(t.db, "owner", "A");
  B = await makeHousehold(t.db, "owner", "B");
  const cat = await seedCatalogFixture(t.db);
  for (const [ctx, tag] of [[A, "A"], [B, "B"]] as const) {
    const member = await dal.createFamilyMember(ctx, { name: `סוד-${tag}-ילד`, relation: "child" });
    const provider = await dal.createProvider(ctx, { name: `סוד-${tag}-ספק`, kind: "therapist", entitlementId: cat.therapy.id });
    await dal.createExpense(ctx, { familyMemberId: member.id, providerId: provider.id, entitlementId: cat.therapy.id, serviceDate: "2026-10-01", amountPaidAgorot: 10_000 });
    await dal.createDocumentRecord(ctx, { kind: "receipt", storageKey: `key-${tag}`, mime: "image/png", sha256: "a".repeat(64), originalName: `${tag}.png` });
    await dal.createNotification(ctx, { kind: "x", title: `סוד-${tag}-התראה`, dedupeKey: "k" });
  }
}, 60_000);
afterAll(async () => {
  await t.close();
});

describe("exportHouseholdData", () => {
  it("contains only the caller's household and hides storage keys", async () => {
    const out = await exportHouseholdData(A);
    const json = JSON.stringify(out.tables);
    expect(json).toContain("סוד-A-ספק");
    expect(json).not.toContain("סוד-B");
    expect(json).not.toContain("key-A");
    expect(out.tables.expenses).toHaveLength(1);
    expect(out.documents.map((d) => d.storageKey)).toEqual(["key-A"]);
  });
  it("only includes the caller's own notifications", async () => {
    const helper = await addMember(t.db, A.householdId, "helper_view");
    await dal.createNotification(helper, { kind: "x", title: "של המלווה", dedupeKey: "h" });
    const out = await exportHouseholdData(A);
    expect(JSON.stringify(out.tables.notifications)).not.toContain("של המלווה");
    const hv = await exportHouseholdData(helper);
    expect(hv.tables.notifications).toHaveLength(1);
  });
});

describe("household deletion", () => {
  it("only owners may delete the household", async () => {
    const helper = await addMember(t.db, B.householdId, "helper_edit");
    await expect(deleteHousehold(helper)).rejects.toMatchObject({ code: "forbidden" });
  });
  it("blocks account deletion for the sole owner of a shared household", async () => {
    await expect(deleteAccount(B)).rejects.toMatchObject({ code: "conflict" });
  });
  it("deletes a household with its data and returns storage keys, leaving others untouched", async () => {
    const C = await makeHousehold(t.db, "owner", "C");
    await dal.createDocumentRecord(C, { kind: "other", storageKey: "key-C", mime: "image/png", sha256: "c".repeat(64) });
    const { storageKeys } = await deleteHousehold(C);
    expect(storageKeys).toEqual(["key-C"]);
    expect(await t.db.select().from(schema.documents).where(eq(schema.documents.householdId, C.householdId))).toHaveLength(0);
    expect((await dal.listExpenses(A)).length).toBe(1);
  });
  it("deletes an account and its sole household", async () => {
    const D = await makeHousehold(t.db, "owner", "D");
    const res = await deleteAccount(D);
    expect(res.householdsDeleted).toBe(1);
    expect(await t.db.select().from(schema.user).where(eq(schema.user.id, D.userId))).toHaveLength(0);
    expect(await t.db.select().from(schema.households).where(eq(schema.households.id, D.householdId))).toHaveLength(0);
  });
  it("discards only an empty personal household after accepting an invitation", async () => {
    const invitee = await makeHousehold(t.db, "owner", "invitee");
    await t.db.insert(schema.memberships).values({ householdId: A.householdId, userId: invitee.userId, role: "helper_view" });
    expect(await discardPristineHouseholds(invitee.userId, A.householdId)).toBe(1);
    const kept = await makeHousehold(t.db, "owner", "kept");
    await dal.createProvider(kept, { name: "יש נתונים", kind: "other" });
    await t.db.insert(schema.memberships).values({ householdId: A.householdId, userId: kept.userId, role: "helper_view" });
    expect(await discardPristineHouseholds(kept.userId, A.householdId)).toBe(0);
    expect(await makeUser(t.db)).toBeTruthy();
  });
});
