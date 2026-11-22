import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold">הדף לא נמצא</h1>
      <p className="text-base text-muted-foreground">ייתכן שהקישור לא מדויק. אפשר לחזור לדף הבית.</p>
      <Link href="/" className="inline-flex min-h-12 items-center rounded-lg bg-primary px-6 text-base font-medium text-primary-foreground">
        חזרה לדף הבית
      </Link>
    </main>
  );
}
