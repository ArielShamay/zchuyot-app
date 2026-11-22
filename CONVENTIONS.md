# CONVENTIONS

## Hebrew UI copy
- Tone: calm, short, second person ("הוספת קבלה", "אפשר לדלג"), no blame ("לא הצלחנו לקרוא את הקובץ", never "הזנת נתון שגוי").
- No alarmist wording. Amber (`text-attention`, `bg-attention-soft`) for things that need attention. Red (`destructive`) ONLY for destructive confirmations (delete).
- Never invent numbers. Unknown official data: "לא פורסם באתר הרשמי".
- Dates `dd.MM.yyyy` (use `formatDate` from `@/components/shared/format`; `he` locale for long forms), amounts via `Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS" })`.
- Errors say what happened and what to do next, in one sentence.

## UI
- RTL everywhere. Use logical utilities only: `ms-* me-* ps-* pe-* start-* end-* text-start text-end`; never `ml/mr/pl/pr/left/right`.
  Directional icons (arrows/chevrons) get `rtl:rotate-180` when needed.
- Base text >= 16px, touch targets >= 48px (`min-h-12`; `Button` sizes already comply), visible focus rings (global `:focus-visible`; never remove outlines).
- Respect `prefers-reduced-motion` (global CSS already neutralises animation; do not add JS-driven motion without checking it).
- Use tokens (`bg-background`, `text-muted-foreground`, `bg-primary`, `text-attention`...). No raw hex in components.
- Page skeleton: `<PageHeader title description actions />` followed by content. Placeholders use `<PlaceholderPage />`.
- Toasts: `sonner` via `toast()`. Icons: `lucide-react`.

## Server code
- Server Actions live next to the route (`actions.ts`), start with `"use server"`, validate input with zod and return
  `{ ok: true, data } | { ok: false, error }` (error in Hebrew, user-presentable). Use `ActionResult<T>` / `ok()` / `fail()` from `@/lib/action-result`.
- Always call `requireSession()` (or `requireAdmin()`) first, then pass the tenant context to DAL functions.
- Never query tenant tables outside `src/server/dal`. See the tenancy rule in ARCHITECTURE.md.
- No secrets in client components. `src/env.ts` is server-only.

## How to add a page
1. All routes already exist as placeholders under `src/app/(app)/...`. Replace the `PlaceholderPage` body; keep `PageHeader`.
2. Need data? Add DAL function(s) (+ isolation test), then a service if there is orchestration.
3. Mutations: `actions.ts` with zod + `ActionResult`. Client forms: react-hook-form + `@hookform/resolvers/zod`.
4. Do NOT edit `src/config/nav.ts`, `src/db/schema/auth.ts`, `src/db/schema/households.ts`, design tokens or the shell; report needed changes to the lead.
5. Add an e2e test if the page has a new flow (all routes are already covered by the axe test).

## Database
- Schema in `src/db/schema/<area>.ts`, re-exported from `src/db/schema/index.ts`; then `npm run db:generate` (SQL lands in `drizzle/`).
- Every tenant table has `householdId uuid not null references households(id) on delete cascade` and an index on it.

## Testing
- Unit (Vitest): `src/**/*.test.ts`. Engines: 100% coverage target. DAL: isolation tests.
- E2E (Playwright, `e2e/`): mobile (390x844) + desktop projects. Log in with `loginAsDevAdmin(page)` from `e2e/helpers.ts`.
- `npm run check` (typecheck + lint + unit tests) must be green before reporting done.

## Dependencies
No new dependencies without approval from the lead. Everything planned is pre-installed.
