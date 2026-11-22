import { WifiOff } from "lucide-react";

export const metadata = { title: "אין חיבור לאינטרנט" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <WifiOff className="size-12 text-primary" aria-hidden="true" />
      <h1 className="text-2xl font-bold">אין חיבור לאינטרנט</h1>
      <p className="text-base text-muted-foreground">
        אפשר להמשיך כשהחיבור יחזור. מה שכבר שמרת במכשיר לא ילך לאיבוד.
      </p>
    </main>
  );
}
