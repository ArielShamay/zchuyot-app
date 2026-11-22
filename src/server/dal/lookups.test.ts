import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TenantContext } from "@/lib/tenant";
import { makeHousehold, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import * as dal from "./index";

let t: TestDb;
let A: TenantContext;
let B: TenantContext;
let entId: string;
let provA: string;
let memA: string;
let exp1: string;
let exp2: string;

beforeAll(async () => {
  t = await setupTestDb();
  A = await makeHousehold(t.db, "owner", "A");
  B = await makeHousehold(t.db, "owner", "B");
  const cat = await seedCatalogFixture(t.db);
  entId = cat.therapy.id;
  provA = (await dal.createProvider(A, { name: "ספק", kind: "other" })).id;
  memA = (await dal.ensureSelfMember(A, "A")).id;
  const mk = (serviceDate: string, n: string) =>
    dal.createExpense(A, { familyMemberId: memA, providerId: provA, entitlementId: entId, serviceDate, units: 1, amountPaidAgorot: 1000, receiptNumber: n });
  exp2 = (await mk("2026-10-20", "2")).id;
  exp1 = (await mk("2026-10-05", "1")).id;
}, 60_000);
afterAll(async () => {
  await t.close();
});

describe("DAL lookups", () => {
  it("listExpensesByIds returns only own expenses, oldest first, and handles empty / duplicate ids", async () => {
    expect(await dal.listExpensesByIds(A, [])).toEqual([]);
    expect((await dal.listExpensesByIds(A, [exp2, exp1, exp1])).map((e) => e.id)).toEqual([exp1, exp2]);
    expect(await dal.listExpensesByIds(B, [exp1, exp2])).toEqual([]);
  });

  it("getClaimForExpense finds the claim, or null when unclaimed / foreign", async () => {
    expect(await dal.getClaimForExpense(A, exp1)).toBeNull();
    const claim = await dal.createClaimFromExpenses(A, [exp1]);
    expect((await dal.getClaimForExpense(A, exp1))?.id).toBe(claim.id);
    expect(await dal.getClaimForExpense(A, exp2)).toBeNull();
    expect(await dal.getClaimForExpense(B, exp1)).toBeNull();
  });

  it("findDocumentBySha256 and listDocumentsForEntities are household-scoped without row caps", async () => {
    const sha = "d".repeat(64);
    const d = await dal.createDocumentRecord(A, { kind: "receipt", storageKey: "a/1", mime: "image/png", sha256: sha, size: 1, entityType: "expense", entityId: exp1 });
    expect((await dal.findDocumentBySha256(A, sha))?.id).toBe(d.id);
    expect(await dal.findDocumentBySha256(B, sha)).toBeNull();
    expect((await dal.listDocumentsForEntities(A, "expense", [exp1, exp2])).map((x) => x.id)).toEqual([d.id]);
    expect(await dal.listDocumentsForEntities(B, "expense", [exp1])).toEqual([]);
    expect(await dal.listDocumentsForEntities(A, "expense", [])).toEqual([]);
  });

  it("getEntitlementWithCitationsById matches getEntitlementByCode and returns null for unknown ids", async () => {
    const byId = await dal.getEntitlementWithCitationsById(entId);
    const byCode = await dal.getEntitlementByCode("test-therapy");
    expect(byId).toEqual(byCode);
    expect(await dal.getEntitlementWithCitationsById("00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});
