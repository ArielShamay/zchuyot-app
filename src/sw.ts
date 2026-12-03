/// <reference lib="webworker" />
import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig } from "serwist";
import { CacheFirst, ExpirationPlugin, NetworkOnly, Serwist, StaleWhileRevalidate } from "serwist";
// Relative import (not "@/"): this file is bundled on its own by scripts/build-sw.mjs (esbuild).
import { APP_NAME } from "./config/app";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/**
 * Only static, non-personal assets are cached. Everything personal (every /api/* response: decrypted receipts and
 * documents, exports, PDFs; and every page / RSC payload) is network-only, so nothing of the household stays on a
 * shared device after sign-out. (Serwist's defaultCache stored /api GETs and pages for 24h, ignoring no-store.)
 */
const runtimeCaching: RuntimeCaching[] = [
  {
    matcher: ({ sameOrigin, url: { pathname } }) => sameOrigin && pathname.startsWith("/_next/static/"),
    handler: new CacheFirst({ cacheName: "next-static", plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 86400 })] }),
  },
  {
    matcher: ({ sameOrigin, url: { pathname } }) => sameOrigin && (pathname.startsWith("/icons/") || /\.(?:woff2?|ttf|otf)$/i.test(pathname)),
    handler: new StaleWhileRevalidate({ cacheName: "static-assets", plugins: [new ExpirationPlugin({ maxEntries: 64, maxAgeSeconds: 30 * 86400 })] }),
  },
  { matcher: () => true, handler: new NetworkOnly() },
];

/** Same rule as safeNext (src/lib/safe-next.ts): a same-origin path, no "//", no backslash, no control characters. */
function safePath(url: unknown): string {
  if (typeof url !== "string" || !/^\/(?![\/\\])/.test(url) || url.includes("\\") || /[\u0000-\u001f\u007f]/.test(url)) return "/";
  try {
    return new URL(url, self.location.origin).origin === self.location.origin ? url : "/";
  } catch {
    return "/";
  }
}

const serwist = new Serwist({
  // Replaced at build time by scripts/build-sw.mjs (esbuild define).
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching,
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();

// ---- Web Push (payload from src/server/notify/push.ts: {title, body, url, tag}) ----
self.addEventListener("push", (event) => {
  let data: { title?: string; body?: string; url?: string; tag?: string } = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: APP_NAME, body: event.data?.text() ?? "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || APP_NAME, {
      body: data.body || "",
      tag: data.tag,
      icon: "/icons/icon-192.png",
      dir: "rtl",
      lang: "he",
      data: { url: safePath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safePath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of all) {
        if ("focus" in c) {
          await c.focus();
          if ("navigate" in c) await (c as WindowClient).navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
