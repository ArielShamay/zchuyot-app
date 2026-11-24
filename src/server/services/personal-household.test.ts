import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { makeHousehold, makeUser, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import * as dal from "@/server/dal";
import { seedDemoHousehold } from "./demo-seed";
import { createPersonalHousehold, PERSONAL_HOUSEHOLD_NAME } from "./personal-household";

/**
 * A brand-new account (e.g. first "Sign in with Google") must get its OWN, EMPTY household: no demo data, no access to
 * the demo household or to any other user's data.
 */

let t: TestDb;
let demo: TenantContext;
let demoClaimId: string;
const NOW = new Date("2026-11-24T08:00:00Z");

async function newAccount(): Promise<TenantContext> {
  const u = await makeUser(t.db, "משתמש חדש מ-Google");
  const { householdId } = await createPersonalHousehold(u.id);
  return { userId: u.id, householdId, role: "owner" };
}

beforeAll(async () => {
  t = await setupTestDb();
  await seedCatalogFixture(t.db);
  // A household full of demo data (like the shared demo account) already exists.
  demo = await makeHousehold(t.db, "owner", "דמו");
  expect((await seedDemoHousehold(demo, NOW)).seeded).toBe(true);
  demoClaimId = (await dal.listClaims(demo, { limit: 1 }))[0].id;
}, 120_000);

afterAll(async () => {
  await t.close();
});

describe("getPrimaryMembership", () => {
  it("resolves the user's own household and ignores expired memberships", async () => {
    const { getPrimaryMembership } = await import("@/server/auth");
    const me = await newAccount();
    expect((await getPrimaryMembership(me.userId))?.householdId).toBe(me.householdId);

    // A helper membership in someone else's household that has expired grants nothing.
    const helperOnly = await makeUser(t.db, "מלווה שפג תוקפו");
    await t.db.insert(schema.memberships).values({
      householdId: demo.householdId,
      userId: helperOnly.id,
      role: "helper_view",
      expiresAt: new Date(Date.now() - 60_000),
    });
    expect(await getPrimaryMembership(helperOnly.id)).toBeNull();
  }, 60_000); // first import of the auth module is slow under a full parallel run
});

describe("new account (Google sign-up)", () => {
  it("gets exactly one membership: owner of a new household of its own", async () => {
    const me = await newAccount();
    const memberships = await t.db.select().from(schema.memberships).where(eq(schema.memberships.userId, me.userId));
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({ householdId: me.householdId, role: "owner" });
    expect(me.householdId).not.toBe(demo.householdId);

    const [h] = await t.db.select().from(schema.households).where(eq(schema.households.id, me.householdId));
    expect(h.name).toBe(PERSONAL_HOUSEHOLD_NAME);
    // Nobody else is in the new household.
    const members = await dal.listMembers(me);
    expect(members.map((m) => m.userId)).toEqual([me.userId]);
  });

  it("starts completely empty (no demo data)", async () => {
    const me = await newAccount();
    expect(await dal.listClaims(me, { limit: 100 })).toEqual([]);
    expect(await dal.listExpenses(me, { limit: 100 })).toEqual([]);
    expect(await dal.listPayments(me)).toEqual([]);
    expect(await dal.listPayslips(me)).toEqual([]);
    expect(await dal.listTasks(me)).toEqual([]);
    expect(await dal.listProviders(me)).toEqual([]);
    expect(await dal.listApprovals(me)).toEqual([]);
    expect(await dal.listFamilyMembers(me)).toEqual([]);
    expect(await dal.listDocuments(me)).toEqual([]);
    expect(await dal.listInquiries(me)).toEqual([]);
    expect(await dal.listNotifications(me)).toEqual([]);
    expect(await dal.listHouseholdEntitlements(me)).toEqual([]);
    expect(await dal.listActiveYears(me)).toEqual([]);
  });

  it("cannot read the demo household or another new account's data", async () => {
    const me = await newAccount();
    const other = await newAccount();
    expect(other.householdId).not.toBe(me.householdId);

    // Asking for a demo claim by its id returns nothing (as if it did not exist).
    expect(await dal.getClaim(me, demoClaimId)).toBeNull();

    // The other account adds data; I still see nothing of it.
    await dal.createProvider(other, { name: "ספק של משתמש אחר", kind: "therapist" } as never);
    expect(await dal.listProviders(me)).toEqual([]);
    expect((await dal.listProviders(other)).map((p) => p.name)).toEqual(["ספק של משתמש אחר"]);
  });

  it("does not change the demo household", async () => {
    const before = (await dal.listClaims(demo, { limit: 100 })).length;
    await newAccount();
    expect((await dal.listClaims(demo, { limit: 100 })).length).toBe(before);
  });
});
