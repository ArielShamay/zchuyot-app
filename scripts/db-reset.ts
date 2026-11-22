/** Wipes the LOCAL PGlite database (./data/pglite). Refuses to touch a DATABASE_URL database. */
import fs from "node:fs";
import path from "node:path";

if (process.env.DATABASE_URL) {
  console.error("[db:reset] refusing: DATABASE_URL is set (this script only resets local PGlite).");
  process.exit(1);
}
if (process.env.NODE_ENV === "production") {
  console.error("[db:reset] refusing in production");
  process.exit(1);
}

/**
 * Manual recursive delete. Node 24's fs.rmSync silently leaves files behind on Windows when the
 * path contains non-ASCII characters (this project lives under a Hebrew folder name).
 */
function removeDir(dir: string) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) removeDir(full);
    else fs.unlinkSync(full);
  }
  fs.rmdirSync(dir);
}

const dir = path.resolve(process.cwd(), process.env.PGLITE_DIR ?? "./data/pglite");
removeDir(dir);
if (fs.existsSync(dir)) {
  console.error(`[db:reset] could not fully remove ${dir}`);
  process.exit(1);
}
console.log(`[db:reset] removed ${dir}. Run: npm run db:migrate && npm run db:seed`);
