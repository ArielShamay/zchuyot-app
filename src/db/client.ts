import path from "node:path";
import fs from "node:fs";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Driver switch: DATABASE_URL set -> node-postgres; otherwise PGlite persisted in ./data/pglite
 * (override with PGLITE_DIR). Shared by the app AND the CLI scripts (tsx), so it has no
 * "server-only" import and reads process.env directly.
 */
export type DbHandle = { db: Db; close: () => Promise<void>; driver: "pg" | "pglite" };

export function createDb(): DbHandle {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new Pool({ connectionString: url });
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
