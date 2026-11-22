import { notFound } from "next/navigation";
import { UiShowcase } from "@/components/shared/dev/ui-showcase";

export const metadata = { title: "ספריית רכיבים (פיתוח)", robots: { index: false, follow: false } };

/** Dev-only component gallery. Returns 404 in production. */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <UiShowcase />;
}
