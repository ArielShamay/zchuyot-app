"use client";

import { useEffect } from "react";

/** Registers the Serwist-built service worker (production only; dev would fight HMR). */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* offline support is best-effort */
    });
  }, []);
  return null;
}
