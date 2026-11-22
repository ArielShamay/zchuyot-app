import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// CSP: Next injects inline bootstrap scripts, so 'unsafe-inline' is required for script-src
// unless nonces are used (which forces fully dynamic rendering). 'unsafe-eval' only in dev (HMR).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg", "nodemailer", "node-cron", "web-push", "exceljs", "unpdf"],
  // Repo files read at runtime with fs (paths resolved from process.cwd()). Output file tracing cannot see them, so a
  // serverless bundle (Vercel) would miss them without these includes. Keys are route paths (route groups omitted).
  outputFileTracingIncludes: {
    // Hebrew font for the merged-PDF cover page (src/server/pdf/merge.ts).
    "/api/submissions/pdf": ["./src/server/pdf/fonts/**/*"],
    // Admin sources page + its server actions: catalog import (catalog/data + manifest) and snapshot viewer (text only;
    // catalog/sources/raw is ~45 MB and never read by the app).
    "/admin/sources": [
      "./catalog/data/**/*.json",
      "./catalog/sources/manifest.json",
      "./catalog/sources/changes.json",
      "./catalog/sources/text/**/*",
    ],
  },
  // PGlite is a dev/test-only fallback, loaded lazily at runtime (src/db/client.ts). Keep it out of every server trace.
  outputFileTracingExcludes: {
    "/*": ["./node_modules/@electric-sql/pglite/**/*", "./data/**/*", "./tools/**/*", "./catalog/sources/raw/**/*"],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker must never be cached by the HTTP cache and needs root scope.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
