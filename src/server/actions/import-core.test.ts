import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TenantContext } from "@/lib/tenant";
import { makeHousehold, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import * as dal from "@/server/dal";
import { runImport, type ImportRowInput } from "./import-core";

let t: TestDb;
let A: TenantContext;
let ent: string;
const NOW = new Date("2026-11-18T10:00:00Z");

const row = (o: Partial<ImportRowInput> & { rowNumber: number }): ImportRowInput => ({
  date: "2026-10-01",
  provider: "ספק א",
  beneficiary: "אורי",
  description: "פגישות",
  requestedAgorot: 100_000,
  payments: [],
  status: "not_submitted",
  notes: "",
  ...o,
});

beforeAll(async () => {
  t = await setupTestDb();
  A = await makeHousehold(t.db, "owner", "A");
  ent = (await seedCatalogFixture(t.db)).therapy.id;
}, 60_000);
afterAll(async () => {
  await t.close();
});

describe("runImport", () => {
  it("creates providers, members, expenses, claims and payments, and derives statuses", async () => {
    const summary = await runImport(
      A,
      [
        row({ rowNumber: 2 }),
        row({ rowNumber: 3, date: "2026-09-01", status: "submitted", requestedAgorot: 50_000 }),
        row({ rowNumber: 4, date: "2026-08-01", provider: "ספק ב", beneficiary: "דניאל", status: "paid", requestedAgorot: 80_000, payments: [{ amountAgorot: 80_000, month: "2026-10-01" }] }),
        row({ rowNumber: 5, date: "2026-07-01", provider: "ספק ב", status: "paid", requestedAgorot: 383_000, payments: [{ amountAgorot: 344_700, month: "2026-05-01" }, { amountAgorot: 38_300, month: "2026-11-01" }] }),
        row({ rowNumber: 6, date: "2026-06-01", status: "rejected", requestedAgorot: 10_000 }),
        row({ rowNumber: 7, date: "2026-05-01", status: "needs_completion", requestedAgorot: 20_000 }),
      ],
      { entitlementId: ent, defaultBeneficiaryId: null, selfName: "אני", now: NOW },
    );
    expect(summary.errors).toEqual([]);
    expect(summary.expensesCreated).toBe(6);
    expect(summary.claimsCreated).toBe(5);
    expect(summary.paymentsCreated).toBe(3);
    expect(summary.providersCreated).toBe(2);
    expect(summary.membersCreated).toBe(2);
    const claims = await dal.listClaims(A);
    const byStatus = Object.fromEntries(claims.map((c) => [c.requestedAgorot, c.status]));
    expect(byStatus[50_000]).toBe("submitted");
    // paid / partially_paid is derived from the engine's expected refund (fixture rates), never left at "submitted"
    expect(["paid", "partially_paid"]).toContain(byStatus[80_000]);
    expect(["paid", "partially_paid"]).toContain(byStatus[383_000]);
    expect(byStatus[10_000]).toBe("rejected");
    expect(byStatus[20_000]).toBe("needs_completion");
    const payments = await dal.listPayments(A);
    expect(payments).toHaveLength(3);
    expect(payments.every((p) => p.unallocatedAgorot === 0)).toBe(true);
    expect((await dal.listExpenses(A)).length).toBe(6);
  });

  it("is idempotent: re-importing the same rows skips duplicates", async () => {
    const summary = await runImport(A, [row({ rowNumber: 2 })], { entitlementId: ent, defaultBeneficiaryId: null, selfName: "אני", now: NOW });
    expect(summary.expensesCreated).toBe(0);
    expect(summary.duplicatesSkipped).toBe(1);
  });

  it("reports row errors without stopping, and read-only helpers cannot import", async () => {
    const summary = await runImport(A, [row({ rowNumber: 2, date: "2026-03-01", requestedAgorot: 12_345 }), row({ rowNumber: 3, date: "2026-03-02", requestedAgorot: 54_321 })], { entitlementId: "00000000-0000-4000-8000-000000000000", defaultBeneficiaryId: null, selfName: "אני", now: NOW });
    expect(summary.expensesCreated).toBe(0);
    expect(summary.errors).toHaveLength(2);
    const hv: TenantContext = { ...A, role: "helper_view" };
    await expect(runImport(hv, [row({ rowNumber: 2, date: "2026-02-02" })], { entitlementId: ent, defaultBeneficiaryId: null, selfName: "אני", now: NOW })).rejects.toMatchObject({ code: "forbidden" });
  });
});
