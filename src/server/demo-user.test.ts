import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { makeHousehold, setupTestDb, type TestDb } from "@/test/db";
import { createTask } from "@/server/dal/tasks";
import { DomainError } from "@/server/dal/errors";
import { changeUserRole, getUserLabels, listUsers } from "@/server/admin/users";
import { markVerified } from "@/server/admin/catalog-admin";
import { DEMO_ADMIN_READ_ONLY, DEMO_EMAIL, DEMO_LOGIN_GLOBAL_LIMIT, DEMO_LOGIN_LIMIT, DEMO_USER_ID } from "./demo";
import { consumeDemoLoginRate, ensureDemoUser, resetDemoHousehold } from "./demo-user";

let t: TestDb;
beforeAll(async () => {
  t = await setupTestDb();
}, 60_000);
afterAll(async () => {
  await t.close();
});

/** Stub seeder: one task in the demo household (the real seed is covered elsewhere and is slow). */
const seeded: string[] = [];
const seed = async (ctx: TenantContext) => {
  seeded.push(ctx.householdId);
  await createTask(ctx, { title: "משימת דמו", dueOn: null, priority: "normal" });
};

async function counts() {
  const users = await t.db.select().from(schema.user).where(eq(schema.user.email, DEMO_EMAIL));
  const accounts = await t.db.select().from(schema.account).where(and(eq(schema.account.userId, DEMO_USER_ID), eq(schema.account.providerId, "credential")));
  const memberships = await t.db.select().from(schema.memberships).where(eq(schema.memberships.userId, DEMO_USER_ID));
  return { users, accounts, memberships };
}

describe("ensureDemoUser", () => {
  it("creates the demo account once, even under concurrent clicks", async () => {
    const results = await Promise.all([ensureDemoUser({ seed }), ensureDemoUser({ seed }), ensureDemoUser({ seed })]);
    await ensureDemoUser({ seed });
    const c = await counts();
    expect(c.users).toHaveLength(1);
    expect(c.users[0]).toMatchObject({ id: DEMO_USER_ID, name: "משתמש דמו", role: "admin", emailVerified: true, banned: false });
    expect(c.accounts).toHaveLength(1);
    expect(c.accounts[0].password).toBeTruthy();
    expect(c.memberships).toHaveLength(1);
    expect(c.memberships[0].role).toBe("owner");
    expect(new Set(results.map((r) => r.householdId)).size).toBe(1);
    expect(seeded).toHaveLength(1);
    expect(results.filter((r) => r.seeded)).toHaveLength(1);
  });

  it("restores the admin role and lifts a ban on the next login", async () => {
    await t.db.update(schema.user).set({ role: "user", banned: true }).where(eq(schema.user.id, DEMO_USER_ID));
    await ensureDemoUser({ seed });
    const [u] = (await counts()).users;
    expect(u.role).toBe("admin");
    expect(u.banned).toBe(false);
    expect(seeded).toHaveLength(1);
  });
});

describe("demo user in the admin modules", () => {
  it("is rejected on admin mutations even when the caller forgets the readOnly flag", async () => {
    const actor = { userId: DEMO_USER_ID, platformRole: "admin" };
    await expect(changeUserRole(actor, DEMO_USER_ID, "user")).rejects.toThrow(DomainError);
    await expect(markVerified(actor, "nope", true)).rejects.toMatchObject({ messageHe: DEMO_ADMIN_READ_ONLY });
  });

  it("sees other users masked, itself in full", async () => {
    const other = await makeHousehold(t.db, "owner", "רונית לוי");
    const demoView = await listUsers({ userId: DEMO_USER_ID, platformRole: "admin", readOnly: true });
    const row = demoView.find((r) => r.id === other.userId)!;
    expect(row.email).toBe(`${other.email[0]}***@test.local`);
    expect(row.name).toBe("ר. ל.");
    expect(demoView.find((r) => r.id === DEMO_USER_ID)?.email).toBe(DEMO_EMAIL);
    // search runs on the masked values only
    expect(await listUsers({ userId: DEMO_USER_ID, platformRole: "admin" }, { q: "רונית" })).toHaveLength(0);
    expect((await getUserLabels({ userId: DEMO_USER_ID, platformRole: "admin" }, [other.userId]))[other.userId]).toBe("ר. ל.");
    // real admins are unaffected
    const adminView = await listUsers({ userId: "real-admin", platformRole: "admin" });
    expect(adminView.find((r) => r.id === other.userId)?.email).toBe(other.email);
  });
});

describe("resetDemoHousehold", () => {
  it("deletes only the demo household's data and re-seeds it", async () => {
    const other = await makeHousehold(t.db, "owner", "משק אחר");
    await createTask(other, { title: "משימה של מישהו אחר", dueOn: null, priority: "normal" });
    const { householdId } = await ensureDemoUser({ seed });
    const demoCtx: TenantContext = { userId: DEMO_USER_ID, householdId, role: "owner" };
    await createTask(demoCtx, { title: "נוסף בזמן הדמו", dueOn: null, priority: "normal" });
    await t.db.update(schema.user).set({ name: "שם ששונה" }).where(eq(schema.user.id, DEMO_USER_ID));

    const r = await resetDemoHousehold({ seed });
    expect(r).toMatchObject({ reset: true, seeded: true });
    expect(seeded).toHaveLength(2);

    const demoTasks = await t.db.select().from(schema.tasks).where(eq(schema.tasks.householdId, householdId));
    expect(demoTasks.map((x) => x.title)).toEqual(["משימת דמו"]);
    const otherTasks = await t.db.select().from(schema.tasks).where(eq(schema.tasks.householdId, other.householdId));
    expect(otherTasks.map((x) => x.title)).toEqual(["משימה של מישהו אחר"]);
    expect((await counts()).users[0].name).toBe("משתמש דמו");
    expect((await counts()).memberships).toHaveLength(1);
  });
});

describe("demo login rate limit", () => {
  beforeEach(async () => {
    await t.db.delete(schema.rateLimit);
  });

  it("allows a fixed number per window per ip", async () => {
    const now = 1_700_000_000_000;
    for (let i = 0; i < DEMO_LOGIN_LIMIT.max; i++) expect((await consumeDemoLoginRate("9.9.9.9", now + i)).allowed).toBe(true);
    const blocked = await consumeDemoLoginRate("9.9.9.9", now + 100);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect((await consumeDemoLoginRate("8.8.8.8", now + 100)).allowed).toBe(true);
    expect((await consumeDemoLoginRate("9.9.9.9", now + DEMO_LOGIN_LIMIT.window * 1000 + 1)).allowed).toBe(true);
  });

  it("enforces a global cap across all ips", async () => {
    const now = 1_700_000_000_000;
    for (let i = 0; i < DEMO_LOGIN_GLOBAL_LIMIT.max; i++) expect((await consumeDemoLoginRate(`10.0.${Math.floor(i / 200)}.${i % 200}`, now + i)).allowed).toBe(true);
    const blocked = await consumeDemoLoginRate("10.9.9.9", now + 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect((await consumeDemoLoginRate("10.9.9.9", now + DEMO_LOGIN_GLOBAL_LIMIT.window * 1000 + 1000)).allowed).toBe(true);
  });

  it("expires old demo-login rows but keeps other rows", async () => {
    const now = 1_700_000_000_000;
    await consumeDemoLoginRate("7.7.7.7", now);
    await t.db.insert(schema.rateLimit).values({ id: "/sign-in/email|1.1.1.1", key: "/sign-in/email|1.1.1.1", count: 1, lastRequest: now - 10_000_000 });
    await consumeDemoLoginRate("6.6.6.6", now + 120_000);
    const ids = (await t.db.select().from(schema.rateLimit)).map((r) => r.id).sort();
    expect(ids).toEqual(["/sign-in/email|1.1.1.1", "demo-login:global", "demo-login:ip:6.6.6.6"]);
  });
});
