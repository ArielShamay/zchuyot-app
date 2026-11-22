import { safeNext } from "@/lib/safe-next";
import { RegisterForm } from "./register-form";

export const metadata = { title: "הרשמה" };
export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <RegisterForm next={safeNext(next)} />;
}
