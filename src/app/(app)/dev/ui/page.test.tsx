// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/components/shared/dev/ui-showcase", () => ({ UiShowcase: () => null }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  notFound.mockClear();
});

describe("/dev/ui page guard", () => {
  // Order matters: the non-production case must run first (JSX runtime is resolved per NODE_ENV).
  it("renders the showcase outside production", async () => {
    const { default: Page } = await import("./page");
    expect(() => Page()).not.toThrow();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("404s in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { default: Page } = await import("./page");
    expect(() => Page()).toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });
});
