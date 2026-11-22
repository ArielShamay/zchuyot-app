import type { ReactNode } from "react";
import { AuthFrame } from "@/components/features/auth/auth-frame";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <AuthFrame tagline="מעקב אחר החזרים, תשלומים וזכויות. במקום אחד, ברור ורגוע.">{children}</AuthFrame>;
}
