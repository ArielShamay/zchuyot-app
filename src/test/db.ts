/**
 * Isolated PGlite database for tests: a fresh temp directory per call (use once per test file), real migrations applied.
 * The app's lazy `db` proxy (src/db) is pointed at it, so DAL / service code runs unchanged.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import type { MembershipRole } from "@/db/schema/enums";

function removeDir(dir: string) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) removeDir(full);
    else fs.unlinkSync(full);
  }
  fs.rmdirSync(dir);
}

export type TestDb = { db: Db; dir: string; close: () => Promise<void> };

export async function setupTestDb(): Promise<TestDb> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zchuyot-test-"));
  const client = new PGlite(dir);
  const db = drizzle(client, { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  const close = async () => {
    delete (globalThis as { __zchuyotDb?: unknown }).__zchuyotDb;
    await client.close();
    removeDir(dir);
  };
  (globalThis as { __zchuyotDb?: unknown }).__zchuyotDb = { db, close, driver: "pglite" };
  return { db, dir, close };
}

let counter = 0;
export async function makeUser(db: Db, name = "משתמש בדיקה") {
  counter += 1;
  const id = `user-${counter}-${Math.random().toString(36).slice(2, 8)}`;
  await db.insert(schema.user).values({ id, name, email: `${id}@test.local` });
  return { id, email: `${id}@test.local`, name };
}

/** Household with an owner (or another role) member. */
export async function makeHousehold(db: Db, role: MembershipRole = "owner", name = "משק בית בדיקה"): Promise<TenantContext & { email: string }> {
  const u = await makeUser(db, name);
  const [h] = await db.insert(schema.households).values({ name }).returning();
  await db.insert(schema.memberships).values({ householdId: h.id, userId: u.id, role });
  return { userId: u.id, householdId: h.id, role, email: u.email };
}

/** Add another member (e.g. a helper) to an existing household. */
export async function addMember(db: Db, householdId: string, role: MembershipRole): Promise<TenantContext & { email: string }> {
  const u = await makeUser(db, `חבר ${role}`);
  await db.insert(schema.memberships).values({ householdId, userId: u.id, role });
  return { userId: u.id, householdId, role, email: u.email };
}

/** Synthetic catalog used only by tests (amounts are NOT official figures). */
export async function seedCatalogFixture(db: Db) {
  const [therapy] = await db
    .insert(schema.entitlements)
    .values({ code: "test-therapy", nameHe: "טיפול (בדיקה)", area: "mental", paymentModel: "claim_refund", status: "published", eligibilityRules: { min_disability_percent: 20 } })
    .returning();
  const [camp] = await db
    .insert(schema.entitlements)
    .values({ code: "test-camp", nameHe: "קייטנה (בדיקה)", area: "children", paymentModel: "claim_refund", status: "published", eligibilityRules: { child_age_min: 3, child_age_max: 14 } })
    .returning();
  const [grant] = await db
    .insert(schema.entitlements)
    .values({ code: "test-grant-june", nameHe: "מענק יוני (בדיקה)", area: "grants_payments", paymentModel: "automatic_grant", paysInMonth: 6, payslipCode: "777", status: "published", eligibilityRules: { min_disability_percent: 10 } })
    .returning();
  await db.insert(schema.entitlementRates).values([
    { entitlementId: therapy.id, labelHe: "תעריף מפגש", amountAgorot: 30_000, unit: "per_session", vat: "included" },
    { entitlementId: camp.id, labelHe: "תקרה שנתית", amountAgorot: 100_000, unit: "per_year", vat: "included" },
    { entitlementId: grant.id, labelHe: "מענק", amountAgorot: 123_400, unit: "one_time", vat: "unknown" },
  ]);
  return { therapy, camp, grant };
}
