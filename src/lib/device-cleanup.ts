"use client";

import { unsubscribePushAction } from "@/server/actions/notifications";

/**
 * Leaves nothing of the account on this device. Call it BEFORE signing out (the push unsubscribe needs the session):
 * - this device stops receiving the account's push notifications (server row + browser subscription);
 * - every Cache Storage cache is deleted (belt and braces: the service worker no longer caches personal data).
 * Never throws: signing out must work even if one of the steps fails.
 */
export async function clearDeviceData(): Promise<void> {
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await unsubscribePushAction(sub.endpoint).catch(() => undefined);
        await sub.unsubscribe().catch(() => undefined);
      }
    }
  } catch {
    // push not supported / permission state: nothing to clean
  }
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Cache Storage unavailable (private mode): nothing stored
  }
}
