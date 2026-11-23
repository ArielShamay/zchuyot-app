/**
 * Ops script: reset the shared demo account's household to its seeded state (what /api/cron/daily does daily when
 * DEMO_MODE=true). Creates the demo account if it does not exist yet. Deletes ONLY the demo user's own household
 * (and the files it uploaded). DATABASE_URL from the environment wins over .env.local.
 * Usage: npm run db:reset-demo
 */
import { getDbHandle } from "../src/db/client";

async function main() {
  const { resetDemoHousehold, ensureDemoUser } = await import("../src/server/demo-user");
  const r = await resetDemoHousehold();
  if (!r.reset) {
    const created = await ensureDemoUser();
    console.log(`[db:reset-demo] demo account created${created.seeded ? " and seeded" : ""}`);
    return;
  }
  console.log(`[db:reset-demo] demo household reset (${r.filesDeleted} files deleted${r.seeded ? ", re-seeded" : ""})`);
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
