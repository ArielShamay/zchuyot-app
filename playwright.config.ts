import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const testDb = "./data/pglite-e2e";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  globalTimeout: 40 * 60_000,
  retries: 0,
  timeout: 60_000,
  // Dev server compiles routes on first hit; give assertions room for that.
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { actionTimeout: 15_000, navigationTimeout: 30_000, baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", locale: "he-IL" },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    // Fresh throwaway PGlite dir; migrate + seed first, then start the dev server on its own port.
    command: `npm run db:reset && npm run db:migrate && npm run db:seed && npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      PGLITE_DIR: testDb,
      DATABASE_URL: "",
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      BETTER_AUTH_SECRET: "e2e-only-secret-e2e-only-secret-e2e-only-secret",
      DEV_ADMIN_LOGIN: "true",
      DISABLE_SCHEDULER: "true",
      NODE_ENV: "development",
    },
  },
});
