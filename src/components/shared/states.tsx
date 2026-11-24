"use client";

import { CloudOff, RefreshCw, WifiOff } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type LoadingStateProps = {
  /** list = rows, cards = stacked cards, page = header + cards. */
  variant?: "list" | "cards" | "page";
  rows?: number;
  label?: string;
  className?: string;
};

/** Skeleton placeholder. Announced once as "טוען…" (polite status), shapes are hidden from assistive tech. */
export function LoadingState({ variant = "list", rows = 3, label = "טוען…", className }: LoadingStateProps) {
  return (
    <div role="status" aria-busy="true" data-slot="loading-state" className={cn("flex flex-col gap-3", className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-3">
        {variant === "page" ? (
          <div className="mb-2 flex flex-col gap-2">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        ) : null}
        {Array.from({ length: rows }, (_, i) =>
          variant === "list" ? (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ) : (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ),
        )}
      </div>
    </div>
  );
}

type ErrorStateProps = {
  title?: string;
  /** One sentence: what happened and what to do. */
  description?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
};

/** Calm load-failure state with a retry button. Use in error.tsx boundaries and failed fetches. */
export function ErrorState({
  title = "משהו לא נטען כמו שצריך",
  description = "זה קורה לפעמים. אפשר לנסות שוב, ואם זה חוזר, נסו מאוחר יותר.",
  onRetry,
  retryLabel = "ניסיון נוסף",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="status"
      data-slot="error-state"
      className={cn("flex flex-col items-center gap-3 px-4 py-10 text-center", className)}
    >
      <span className="flex size-14 items-center justify-center rounded-xl surface-attention-soft text-attention-soft-foreground">
        <CloudOff className="size-7" aria-hidden="true" />
      </span>
      <p className="text-lg font-bold text-brand-ink">{title}</p>
      {description ? <p className="max-w-prose text-base text-muted-foreground">{description}</p> : null}
      {onRetry ? (
        <Button onClick={onRetry} size="lg" className="mt-1">
          <RefreshCw aria-hidden="true" />
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Subscribes to navigator.onLine. Server snapshot is "online" so SSR never flashes the banner. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/** Thin banner shown only while offline. Place once near the top of the shell/page. */
export function OfflineBanner({
  online,
  message = "אין חיבור לאינטרנט כרגע. אפשר להמשיך לעיין, ופעולות שצריכות חיבור יחכו.",
  className,
}: {
  /** Override detection (showcase/tests). */
  online?: boolean;
  message?: string;
  className?: string;
}) {
  const detected = useOnline();
  const isOnline = online ?? detected;
  if (isOnline) return null;
  return (
    <div
      role="status"
      data-slot="offline-banner"
      className={cn("flex items-center gap-2 surface-attention-soft px-4 py-2 text-base text-attention-soft-foreground", className)}
    >
      <WifiOff className="size-5 shrink-0" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}
