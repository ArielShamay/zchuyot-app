import { Hammer } from "lucide-react";
import { PageHeader } from "./page-header";
import { Card, CardContent } from "@/components/ui/card";

/** Temporary body for routes that later agents will fill in. */
export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <Card>
        <CardContent className="flex items-center gap-3 py-6 text-muted-foreground">
          <Hammer className="size-6 shrink-0" aria-hidden="true" />
          <p>המסך הזה בבנייה. בקרוב יהיה כאן הכול.</p>
        </CardContent>
      </Card>
    </>
  );
}
