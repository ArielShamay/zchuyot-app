import path from "node:path";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "../src/db/client";
import { importLegacyAdminAudit } from "../src/server/admin/audit";

async function main() {
  const handle = createDb();
  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  if (handle.driver === "pg") {
    await migratePg(handle.db as never, { migrationsFolder });
  } else {
    // Lazy: PGlite is only loaded for the local embedded database, never when DATABASE_URL is set.
    const { migrate: migratePglite } = await import("drizzle-orm/pglite/migrator");
    await migratePglite(handle.db as never, { migrationsFolder });
  }
  const legacy = await importLegacyAdminAudit(handle.db);
  if (legacy.imported > 0) console.log(`[db:migrate] imported ${legacy.imported} legacy admin-audit entries (${legacy.backfilled} verified_by back-filled)`);
  await handle.close();
  console.log(`[db:migrate] done (${handle.driver})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
