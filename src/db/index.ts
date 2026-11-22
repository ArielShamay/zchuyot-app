import { getDbHandle, type Db } from "./client";
import * as schema from "./schema";

/**
 * Lazy proxy: the database (PGlite!) is only opened on the first query, never on module import.
 * This matters because `next build` imports route modules in many worker processes, and PGlite
 * must not be opened by several processes on the same directory.
 */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = getDbHandle().db as unknown as Record<string | symbol, unknown>;
    const value = real[prop];
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});

export { schema };
export type { Db } from "./client";
