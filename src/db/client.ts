import path from "node:path";
import fs from "node:fs";
import { createRequire } from "node:module";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { drizzle as DrizzlePglite } from "drizzle-orm/pglite";
import type { PGlite as PGliteClass } from "@electric-sql/pglite";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Driver switch: DATABASE_URL set -> node-postgres; otherwise PGlite persisted in ./data/pglite
 * (override with PGLITE_DIR). Shared by the app AND the CLI scripts (tsx), so it has no
 * "server-only" import and reads process.env directly.
 */
export type DbHandle = { db: Db; close: () => Promise<void>; driver: "pg" | "pglite" };

/**
 * Pool settings. On Vercel (serverless) every function instance has its own pool, so keep it small and let idle
 * connections go quickly; Neon's pooler (the "-pooler" host) multiplexes them. TLS comes from the URL
 * (`?sslmode=require`, which Neon connection strings already contain).
 */
export function poolConfig(url: string, env: Record<string, string | undefined> = process.env): PoolConfig {
  if (env.VERCEL) return { connectionString: url, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 };
  return { connectionString: url };
}

/**
 * PGlite (dev/test only) is loaded lazily, at runtime, from the project's node_modules. The specifiers are not static
 * imports, so neither the bundler nor output file tracing pulls PGlite (and its ~26 MB of wasm) into the server build
 * or a Vercel function, and nothing PGlite-related is ever evaluated when DATABASE_URL is set.
 */
function loadPglite(): { PGlite: typeof PGliteClass; drizzle: typeof DrizzlePglite } {
  const req = createRequire(path.join(/*turbopackIgnore: true*/ process.cwd(), "package.json"));
  const pgliteId = ["@electric-sql", "pglite"].join("/");
  const driverId = ["drizzle-orm", "pglite"].join("/");
  const { PGlite } = req(/*turbopackIgnore: true*/ pgliteId) as { PGlite: typeof PGliteClass };
  const { drizzle } = req(/*turbopackIgnore: true*/ driverId) as { drizzle: typeof DrizzlePglite };
  return { PGlite, drizzle };
}

export function createDb(): DbHandle {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new Pool(poolConfig(url));
    return {
      db: drizzlePg(pool, { schema }) as unknown as Db,
      close: () => pool.end(),
      driver: "pg",
    };
  }
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("DATABASE_URL is required in production (refusing to fall back to embedded PGlite). See docs/operations.md.");
  }
  const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.PGLITE_DIR ?? "./data/pglite");
  fs.mkdirSync(dir, { recursive: true });
  const { PGlite, drizzle: drizzlePglite } = loadPglite();
  const client = new PGlite(dir);
  return {
    db: drizzlePglite(client, { schema }) as unknown as Db,
    close: () => client.close(),
    driver: "pglite",
  };
}

const g = globalThis as unknown as { __zchuyotDb?: DbHandle };

/** Singleton for the running app (survives Next dev HMR). */
export function getDbHandle(): DbHandle {
  g.__zchuyotDb ??= createDb();
  return g.__zchuyotDb;
}
