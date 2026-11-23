// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOOGLE_ERROR_MESSAGE, GOOGLE_NOT_LINKED_MESSAGE, googleErrorMessage, googleRedirects } from "./google-sign-in";
import LoginPage from "@/app/(auth)/login/page";
import RegisterPage from "@/app/(auth)/register/page";
import VerifyPage from "@/app/(auth)/verify/page";

let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => search,
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { signIn: { social: vi.fn(), email: vi.fn(), emailOtp: vi.fn() }, emailOtp: {} },
  heAuthError: () => "",
}));

const GOOGLE = "כניסה עם Google";

function setGoogleEnv(on: boolean) {
  if (on) {
    vi.stubEnv("GOOGLE_CLIENT_ID", "id.apps.googleusercontent.com");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "s3cret");
  } else {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
  }
}

beforeEach(() => {
  search = new URLSearchParams();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("Google button visibility", () => {
  it("is hidden on /login, /register and /verify when the env vars are not set", async () => {
    setGoogleEnv(false);
    render(LoginPage());
    expect(screen.queryByRole("button", { name: GOOGLE })).toBeNull();
    expect(screen.getByRole("button", { name: "כניסה" })).toBeInTheDocument();
    cleanup();
    render(await RegisterPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole("button", { name: GOOGLE })).toBeNull();
    cleanup();
    render(await VerifyPage({ searchParams: Promise.resolve({ email: "a@b.co" }) }));
    expect(screen.queryByRole("button", { name: "או להיכנס עם Google" })).toBeNull();
  });

  it("is hidden when only one of the env vars is set", () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    render(LoginPage());
    expect(screen.queryByRole("button", { name: GOOGLE })).toBeNull();
  });

  it("is shown (with a hidden icon) when Google is configured", async () => {
    setGoogleEnv(true);
    render(LoginPage());
    const btn = screen.getByRole("button", { name: GOOGLE });
    expect(btn.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    cleanup();
    render(await RegisterPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("button", { name: GOOGLE })).toBeInTheDocument();
    cleanup();
    render(await VerifyPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("button", { name: "או להיכנס עם Google" })).toBeInTheDocument();
  });

  it("shows the Hebrew error after a failed Google round trip", async () => {
    setGoogleEnv(true);
    search = new URLSearchParams({ error: "access_denied" });
    render(LoginPage());
    expect(screen.getByRole("alert")).toHaveTextContent(GOOGLE_ERROR_MESSAGE);
    cleanup();
    render(await RegisterPage({ searchParams: Promise.resolve({ error: "state_mismatch" }) }));
    expect(screen.getByRole("alert")).toHaveTextContent(GOOGLE_ERROR_MESSAGE);
  });
});

describe("Google flow helpers", () => {
  it("maps OAuth errors to Hebrew", () => {
    expect(googleErrorMessage(null)).toBeNull();
    expect(googleErrorMessage("")).toBeNull();
    expect(googleErrorMessage("access_denied")).toBe(GOOGLE_ERROR_MESSAGE);
    expect(googleErrorMessage("account_not_linked")).toBe(GOOGLE_NOT_LINKED_MESSAGE);
    expect(googleErrorMessage("unable_to_link_account")).toBe(GOOGLE_NOT_LINKED_MESSAGE);
  });

  it("sends new users to onboarding like an email sign-up, and keeps `next`", () => {
    expect(googleRedirects("/", "/login")).toEqual({ callbackURL: "/", newUserCallbackURL: "/onboarding", errorCallbackURL: "/login" });
    expect(googleRedirects("/invite?token=x", "/register")).toEqual({
      callbackURL: "/invite?token=x",
      newUserCallbackURL: "/invite?token=x",
      errorCallbackURL: "/register?next=%2Finvite%3Ftoken%3Dx",
    });
  });
});
