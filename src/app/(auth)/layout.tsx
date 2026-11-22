import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="text-center">
        <p className="text-4xl font-bold text-primary">זכויות</p>
        <p className="mt-1 text-base text-muted-foreground">מעקב אחר החזרים, תשלומים וזכויות. במקום אחד, ברור ורגוע.</p>
      </div>
      {children}
    </main>
  );
}
