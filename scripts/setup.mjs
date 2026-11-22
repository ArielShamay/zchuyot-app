// `npm run setup`: creates .env.local with freshly generated secrets (never printed),
// enables the dev admin shortcut, then migrates and seeds. Safe to re-run (keeps existing values).
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const file = ".env.local";
mkdirSync("data", { recursive: true });

const current = existsSync(file) ? readFileSync(file, "utf8") : "";
const has = (key) => new RegExp(`^${key}=.+$`, "m").test(current);
const additions = [];

if (!has("BETTER_AUTH_SECRET")) additions.push(`BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}`);
if (!has("FILE_ENCRYPTION_KEY")) additions.push(`FILE_ENCRYPTION_KEY=${randomBytes(32).toString("hex")}`);
if (!has("BETTER_AUTH_URL")) additions.push("BETTER_AUTH_URL=http://localhost:3000");
if (!has("DEV_ADMIN_LOGIN")) additions.push("DEV_ADMIN_LOGIN=true");
if (!has("ANTHROPIC_MODEL")) additions.push("ANTHROPIC_MODEL=claude-haiku-5-5");

if (additions.length > 0) {
  const sep = current && !current.endsWith("\n") ? "\n" : "";
  writeFileSync(file, current + sep + additions.join("\n") + "\n", "utf8");
  console.log(`[setup] wrote ${additions.length} setting(s) to ${file} (secrets not printed)`);
} else {
  console.log(`[setup] ${file} already complete`);
}

const run = (script) => {
  const r = spawnSync(`npm run ${script}`, { stdio: "inherit", shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run("db:migrate");
run("db:seed");
console.log("[setup] done. Start with: npm run dev  (then use the dev admin button on /login)");
