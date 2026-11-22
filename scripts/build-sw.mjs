// Bundles src/sw.ts (Serwist) into public/sw.js. Bundler-agnostic (works with Turbopack and webpack).
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

// Revision for precached offline page: changes whenever the page source changes.
const offlineSrc = readFileSync("src/app/offline/page.tsx", "utf8");
const revision = createHash("sha1").update(offlineSrc).digest("hex").slice(0, 12);

const iconDir = "public/icons";
const iconEntries = readdirSync(iconDir)
  .filter((f) => f.endsWith(".png") && statSync(path.join(iconDir, f)).isFile())
  .map((f) => ({ url: `/icons/${f}`, revision: null }));

await build({
  entryPoints: ["src/sw.ts"],
  outfile: "public/sw.js",
  bundle: true,
  minify: true,
  sourcemap: false,
  target: "es2020",
  platform: "browser",
  format: "iife",
  define: {
    "self.__SW_MANIFEST": JSON.stringify([{ url: "/offline", revision }, ...iconEntries]),
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV === "production" ? "production" : "development"),
  },
});
console.log("[build-sw] public/sw.js written");
