import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // Component tests opt in with: // @vitest-environment jsdom
    setupFiles: ["./vitest.setup.ts"],
    coverage: { provider: "v8", include: ["src/lib/**", "src/server/**"], reporter: ["text", "html"] },
  },
});
