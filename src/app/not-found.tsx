import Link from "next/link";
import { SearchX } from "lucide-react";
import { AuthFrame } from "@/components/features/auth/auth-frame";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFound() {
  return (
    <AuthFrame>
      <Card className="[--card-spacing:--spacing(6)]">
        <CardContent className="flex flex-col items-center gap-4 text-center">
          <span className="flex size-14 items-center justify-center rounded-full surface-accent text-primary">
            <SearchX className="size-7" strokeWidth={1.6} aria-hidden="true" />
          </span>
          <h1 className="text-2xl font-bold text-brand-ink">הדף לא נמצא</h1>
          <p className="text-base text-muted-foreground">ייתכן שהקישור לא מדויק. אפשר לחזור לדף הבית.</p>
          <Button asChild size="lg">
            <Link href="/">חזרה לדף הבית</Link>
          </Button>
        </CardContent>
      </Card>
    </AuthFrame>
  );
}
