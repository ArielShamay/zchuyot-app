import { defineConfig } from "drizzle-kit";

// Used by `db:generate` (no DB needed) and `db:studio`. Migrations are applied by scripts/migrate.ts
// so the same code path works for node-postgres and PGlite.
const url = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  ...(url
    ? { dbCredentials: { url } }
    : { driver: "pglite", dbCredentials: { url: process.env.PGLITE_DIR ?? "./data/pglite" } }),
});
