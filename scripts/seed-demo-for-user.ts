/**
 * One-off ops script: seed the fictional demo household for an existing user (works against production).
 * Usage: npm run db:seed-demo -- someone@example.com
 * DATABASE_URL from the environment wins over .env.local. Idempotent: skips when the household already has providers.
 * Never prints the email or any secret.
 */
import { getDbHandle } from "../src/db/client";

async function main() {
  const email = process.argv[2]?.trim();
  if (!email || !email.includes("@")) {
    console.error("usage: npm run db:seed-demo -- <user-email>");
    process.exitCode = 2;
    return;
  }
  const { and, eq, sql } = await import("drizzle-orm");
  const { db, schema } = await import("../src/db");
  const { seedDemoHousehold, DEMO_HOUSEHOLD_NAME } = await import("../src/server/services/demo-seed");

  const [u] = await db.select({ id: schema.user.id }).from(schema.user).where(sql`lower(${schema.user.email}) = ${email.toLowerCase()}`).limit(1);
  if (!u) {
    console.error("[db:seed-demo] no user found with that email");
    process.exitCode = 1;
    return;
  }
  const [m] = await db
    .select({ householdId: schema.memberships.householdId })
    .from(schema.memberships)
    .where(and(eq(schema.memberships.userId, u.id), eq(schema.memberships.role, "owner")))
    .limit(1);
  if (!m) {
    console.error("[db:seed-demo] user has no owner membership / household");
    process.exitCode = 1;
    return;
  }
  // seedDemoHousehold renames the household to the demo name itself, only when it actually seeds.
  const r = await seedDemoHousehold({ userId: u.id, householdId: m.householdId, role: "owner" });
  console.log(
    r.seeded
      ? `[db:seed-demo] demo household "${DEMO_HOUSEHOLD_NAME}" created`
      : "[db:seed-demo] household already has data (providers exist); nothing changed",
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getDbHandle().close().catch(() => {});
    process.exit(process.exitCode ?? 0);
  });
