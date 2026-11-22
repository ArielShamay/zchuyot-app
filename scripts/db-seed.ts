/**
 * Seed placeholder. Currently seeds only the TEMPORARY dev admin (admin@zchuyot.local).
 * The domain stage adds the entitlement catalog + demo household here.
 */
import { getDbHandle } from "../src/db/client";
import { devAdminAllowed } from "../src/server/dev-admin";

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.log("[db:seed] skipped in production");
    return;
  }
  if (devAdminAllowed()) {
    // Imported lazily so env (BETTER_AUTH_SECRET) is already loaded.
    const { ensureDevAdmin } = await import("../src/server/dev-admin-user");
    await ensureDevAdmin();
    console.log("[db:seed] dev admin ready (admin@zchuyot.local)");
  } else {
    console.log("[db:seed] DEV_ADMIN_LOGIN is not true; nothing to seed");
  }

  // (a) official catalog, if catalog/data has files (skips gracefully when empty)
  const { importCatalog, formatImportReport } = await import("../src/server/services/catalog-import");
  const report = await importCatalog();
  console.log(formatImportReport(report));

  // (b) fictional demo household attached to the dev admin
  if (devAdminAllowed()) {
    const { and, eq } = await import("drizzle-orm");
    const { db, schema } = await import("../src/db");
    const { seedDemoHousehold, DEMO_HOUSEHOLD_NAME } = await import("../src/server/services/demo-seed");
    const [u] = await db.select().from(schema.user).where(eq(schema.user.email, "admin@zchuyot.local")).limit(1);
    const [m] = u ? await db.select().from(schema.memberships).where(and(eq(schema.memberships.userId, u.id), eq(schema.memberships.role, "owner"))).limit(1) : [];
    if (m) {
      const r = await seedDemoHousehold({ userId: u.id, householdId: m.householdId, role: "owner" });
      console.log(r.seeded ? `[db:seed] demo household "${DEMO_HOUSEHOLD_NAME}" created` : "[db:seed] demo household already present");
    }
  }
  await getDbHandle().close();
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
