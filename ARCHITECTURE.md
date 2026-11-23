# ARCHITECTURE

"זכויות" is a Hebrew (RTL), mobile-first PWA that helps recognized IDF disabled veterans and their helpers track
Ministry of Defense Rehabilitation Department refund requests, payments (mostly lines in the monthly benefits payslip)
and entitlements.

Stack: Next.js (App Router, TypeScript strict) · Tailwind v4 + shadcn/ui (Radix) · Drizzle ORM (PGlite in dev,
node-postgres in prod) · Better Auth · Serwist (PWA) · Vitest + Playwright (+ axe).

## Layers

```
UI (src/app, src/components)           React Server Components + small client islands
  -> Server Actions / route handlers   validate with zod, return {ok, error}
    -> Services (src/server/services)  orchestration, transactions, external APIs (OCR, email)
      -> DAL (src/server/dal)          the ONLY place that queries tenant tables
        -> DB (src/db)                 Drizzle schema + client
Pure domain logic: src/lib/engines     no I/O, 100% unit tested (expectedRefund, claimStateMachine, ...)
```

Rules: UI never imports `src/db` directly. Engines never import anything from `src/server` or `src/db`.

## Folders

| Path | What |
|---|---|
| `src/app/(app)/**` | Authenticated app shell routes (all placeholders exist; fill them in) |
| `src/app/(auth)/**` | /login /register /verify /forgot-password /reset-password |
| `src/app/api/auth/[...all]` | Better Auth handler; `src/app/api/dev-admin` = dev admin login (guarded) |
| `src/components/ui` | shadcn primitives (generated; RTL-converted) |
| `src/components/shared` | App components: AppShell, BottomNav, Sidebar, PageHeader, PlaceholderPage, ... |
| `src/config/nav.ts` | ONE navigation config (scaffold-owned) |
| `src/server/auth.ts` | Better Auth instance (server only) |
| `src/server/session.ts` | `requireSession()`, `requireAdmin()`, tenant context helpers |
| `src/server/dal` | Data access, every function takes a `TenantContext` |
| `src/server/services` | Business services |
| `src/server/email` | Mail sender abstraction (dev: console + `data/dev-mail.log`; prod: SMTP) |
| `src/server/storage` | AES-256-GCM encrypted file storage behind `StorageAdapter`: local disk or Vercel Blob (`getStorage()`, see docs/operations.md) |
| `src/server/ocr` | (later) Anthropic-based extraction |
| `src/lib/engines` | Pure domain logic |
| `src/db/schema/*.ts` | One file per area + `index.ts` barrel. `drizzle/` holds generated SQL migrations |
| `src/db/client.ts` | Driver switch (see below). `scripts/` = CLI (migrate, seed, reset, setup) |
| `e2e/` | Playwright tests (+ a11y over all routes) |

## Data flow

1. Request hits `src/proxy.ts` (Next 16 name for middleware): cheap session-cookie check, redirects anonymous users to `/login`.
2. `(app)/layout.tsx` does the authoritative check (`requireSession()`), loads the household membership and renders the shell.
   `/admin/*` additionally requires platform role `admin` or `content_editor` (`admin/layout.tsx`).
3. Pages are Server Components; they call DAL functions with the tenant context. Mutations are Server Actions.
4. Better Auth owns users/sessions/accounts/verification. On the first sign-up (password, OTP, or dev admin) a database hook
   creates a `households` row plus an `owner` membership.

## Database driver switch

`src/db/client.ts`: `DATABASE_URL` set -> `node-postgres` pool; otherwise PGlite persisted at `./data/pglite`
(override with `PGLITE_DIR`). PGlite is single-process: do not run two Node processes against the same directory
(stop the dev server before `npm run db:migrate` / `db:seed` / `db:reset`; Playwright uses its own dir).

Scripts: `npm run db:generate | db:migrate | db:studio | db:seed | db:reset`.

## TENANCY RULE (security critical)

> Every DAL function takes a session/tenant context (`{ userId, householdId, role }`) as its FIRST argument and filters
> by `householdId`. There is no DAL function that reads tenant data without it. Write-capable functions also reject
> `role === "helper_view"`. Global (non-tenant) data such as the entitlement catalog lives in its own DAL files
> and never joins tenant rows without the filter. Every DAL module ships with an isolation test (user A cannot see B).

## Roles

- Platform role on `user.role`: `user | content_editor | admin` (Better Auth admin plugin).
- Household role on `memberships.role`: `owner | helper_edit | helper_view`.

## Security

- Headers in `next.config.ts` (CSP, frame-ancestors none, referrer-policy, permissions-policy with camera=self, HSTS).
- CSRF: Better Auth defaults (origin check + SameSite cookies). Rate limits on auth endpoints (DB-backed).
- Env validated with zod in `src/env.ts`.
- Dev admin login: only when `DEV_ADMIN_LOGIN=true` AND `NODE_ENV!=="production"`; guarded again server-side in the route.
  To remove it: delete `src/app/api/dev-admin`, `src/server/dev-admin.ts` and the login button.
- Public demo (`DEMO_MODE=true`, works in production): registration closed (`/register` notice, Better Auth `disableSignUp`
  + before-hook), `/login` shows "כניסת דמו" -> `POST /api/demo-login` (404 when off, same-origin, 10/min per IP in
  `rate_limit`) which lazily creates `demo@zchuyot.app` (fixed ids, `src/server/demo-user.ts`) and signs in via
  `auth.api.signInEmail`. The demo user is admin but read-only in admin (`assertAdminWritable` in
  `src/server/admin/guards.ts`, every admin action goes through `writer()`; Better Auth `/admin/*` refused by
  `src/server/demo-auth-hook.ts`), sees other users masked, and cannot change e-mail/password, delete, export, invite or
  subscribe to push. `/api/cron/daily` resets its household daily; manual: `npm run db:reset-demo`.

## PWA

`src/sw.ts` is bundled by `scripts/build-sw.mjs` (esbuild) to `public/sw.js` before `dev`/`build`
(Serwist runtime caching, offline fallback `/~offline`). Manifest: `src/app/manifest.ts`. Icons: `public/icons`
(generated by `scripts/gen-icons.mjs`). The SW is registered only in production builds.
