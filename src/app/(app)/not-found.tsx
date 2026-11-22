import { SearchX } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <>
      <PageHeader title="הדף לא נמצא" />
      <EmptyState
        icon={SearchX}
        title="לא מצאנו את מה שחיפשת"
        description="ייתכן שהפריט נמחק, או שהקישור לא מדויק."
        action={
          <Button asChild size="lg">
            <Link href="/">חזרה לדף הבית</Link>
          </Button>
        }
      />
    </>
  );
}
