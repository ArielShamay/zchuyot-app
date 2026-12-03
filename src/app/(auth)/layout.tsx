import { APP_TAGLINE } from "@/config/app";
import type { ReactNode } from "react";
import { AuthFrame } from "@/components/features/auth/auth-frame";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <AuthFrame tagline={APP_TAGLINE}>{children}</AuthFrame>;
}
