# זכויות (zchuyot-app)

אפליקציית ווב (PWA) בעברית, RTL ו-mobile-first, שעוזרת לנכי צה"ל מוכרים ולעוזריהם לעקוב אחר בקשות להחזר כספי ממחלקת השיקום במשרד הביטחון, תשלומים (בעיקר שורות בתלוש הגמלאות החודשי) וזכאויות.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind v4 + shadcn/ui · Drizzle ORM · Better Auth · Serwist (PWA) · Vitest + Playwright. Node 24, npm.

> **מסמך מערכת מלא בעברית** (תקציר מנהלים, ארכיטקטורה, מה ניסינו בהתחברות, מה קיים ומה נשאר): [docs/SYSTEM-OVERVIEW.he.md](docs/SYSTEM-OVERVIEW.he.md)

## סטטוס נוכחי

- **אתר חי (מצב דמו):** https://zchuyot-app.vercel.app. כפתור "כניסת דמו" מכניס בלחיצה אחת למשק הבית "משפחת כהן (דמו)". ההרשמה סגורה, ואזור הניהול פתוח לצפייה בלבד.
- **תשתית:**
  - Vercel (fra1, Node 24);
  - Neon PostgreSQL 17 (aws-eu-central-1);
  - Vercel Blob פרטי לקבצים מוצפנים;
  - Vercel Cron יומי.
- **עיצוב:** לפי `docs/design/redesign-spec.md`, מצב בהיר בלבד. מצב כהה הוסר.
- **בהמתנה:**
  - שליחת מיילים: מוגדר Gmail SMTP, ממתין לסיסמת אפליקציה ב-`SMTP_PASS`.
  - כניסה עם Google: ענף `feature/google-sign-in`, לא מוזג.

## יכולות עיקריות

- קטלוג זכויות רשמי עם סכומים, תנאי זכאות, מסמכים נדרשים ומועדי הגשה (כל נתון מצוטט מהאתר הרשמי).
- מעקב אחר תביעות להחזר, מכונת מצבים לתביעה וחישוב החזר צפוי.
- העלאת קבלות ומסמכים (מוצפנים ב-AES-256-GCM; בדיסק מקומי או ב-Vercel Blob), OCR אופציונלי של קבלות.
- מצב דמו (`DEMO_MODE=true`): כניסת דמו בלחיצה אחת, הרשמה סגורה, ניהול לקריאה בלבד, איפוס יומי.
- ניתוח תלוש גמלאות והתאמת תשלומים לתביעות.
- משק בית: בעלים ועוזרים (עריכה / צפייה בלבד), בידוד מלא בין משקי בית.
- התראות (פוש, דוא"ל) ותזכורות למועדים; משימות יומיות.
- ייצוא נתונים (Excel / ZIP) ומחיקת נתונים.
- אזור ניהול: ניהול קטלוג, אימות ציטוטים, סקירת שינויים במקורות (`/admin/sources`).
- PWA עם דף `/offline`.

## מדיניות נתונים רשמיים

- **רק מקורות ממשלתיים רשמיים**: רשימת מארחים סגורה ב-`tools/scrape/src/config.mjs` (shikum.mod.gov.il, mod.gov.il, gov.il, mevaker.gov.il וכו'). כל מארח אחר נחסם.
- **ציטוט מילולי**: כל סכום וכל טענה בקטלוג נתמכים בציטוט verbatim מקובץ מקור שמור, עם `content_sha256`. נתון שלא פורסם רשמית מקבל `amount: null` ובממשק: "לא פורסם באתר הרשמי". לעולם לא ממציאים מספרים.
- **robots.txt**: בהחלטה מפורשת של המשתמש נבחר מצב "רשימה סגורה ממוקדת" (`--targeted-list` יחד עם `--override-robots-for-list`): נטענות בדיוק הכתובות שברשימה (`tools/scrape/targeted-urls.txt`), בקצב של בקשה אחת ל-3 שניות. מצב `--check` של מנהל (בדיקת שינויים) רץ אך ורק על אותה רשימה.
- רשומות חדשות נוצרות עם `verified: false`; בן אדם מאשר אותן בממשק הניהול.

## התחלה מהירה (פיתוח)

```bash
npm install
npm run setup     # יוצר .env.local עם סודות (לא מודפסים), מריץ migrate ו-seed
npm run dev       # http://localhost:3000
```

- ב-`/login` יופיע הכפתור "כניסת מנהל (סביבת פיתוח)" (כש-`DEV_ADMIN_LOGIN=true`; בפרודקשן הוא נחסם תמיד). המשתמש: `admin@zchuyot.local`.
- ה-seed טוען את הקטלוג מ-`catalog/data` ובית אב לדוגמה (demo household), אם קיימים בשלב ה-seed הנוכחי.
- ללא `DATABASE_URL` האפליקציה משתמשת ב-PGlite משובץ ב-`./data/pglite`.

## הגדרות אופציונליות

| משתנה | תפקיד |
|---|---|
| `ANTHROPIC_API_KEY` (+ `ANTHROPIC_MODEL`) | OCR וחילוץ נתונים מקבלות. בלי מפתח: הזנה ידנית. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | התראות Web Push. ליצירה: `npm run vapid:generate` |
| `SMTP_HOST/PORT/USER/PASS/FROM` | דוא"ל בפרודקשן. בפיתוח: לוג בקונסולה וב-`data/dev-mail.log` |
| `CRON_SECRET` | סוד (לפחות 24 תווים) ל-`POST /api/cron/daily` ול-`/api/cron/deliver`. ללא סוד: תשובת 503. |
| `DISABLE_SCHEDULER=true` | מכבה את המתזמן הפנימי (node-cron) כשמפעילים cron חיצוני. |
| `FILE_ENCRYPTION_KEY` | 64 תווי hex להצפנת קבצים. **חובה בפרודקשן.** |
| `IMPORT_CATALOG=true` | (ב-Docker) ה-entrypoint מריץ `npm run catalog:import` בכל עלייה. ברירת מחדל ב-compose: `true`. |
| `BLOB_READ_WRITE_TOKEN` / `STORAGE_DRIVER` | אחסון קבצים ב-Vercel Blob. ב-Vercel הדיסק המקומי חסום. ב-Docker מוגדר `STORAGE_DRIVER=local`. |
| `DEMO_MODE=true` | מצב דמו: כניסת דמו, הרשמה סגורה, ניהול לקריאה בלבד לחשבון הדמו. דורש פריסה מחדש אחרי שינוי. |
| `TRUST_PROXY=true` | מחוץ ל-Vercel: אמון בכותרת `x-real-ip` למגבלת הקצב (רק מאחורי פרוקסי שדורס אותה). |

מדיניות סיסמה: לפחות 6 תווים, עם אות גדולה ואות קטנה באנגלית. נאכפת בממשק ובשרת. מומלץ להעלות ל-8 לפני משתמשים אמיתיים.

המתזמן הפנימי רץ בתהליך האפליקציה (Asia/Jerusalem): משימות יומיות ב-07:00, שליחת התראות כל 15 דקות. הוא מיועד למופע יחיד; בהרצה של כמה מופעים כבו אותו וקראו מ-cron חיצוני:

```bash
curl -X POST https://YOUR_HOST/api/cron/daily   -H "x-cron-secret: $CRON_SECRET"
curl -X POST https://YOUR_HOST/api/cron/deliver -H "x-cron-secret: $CRON_SECRET"
```

## סקריפטים

| פקודה | תיאור |
|---|---|
| `npm run dev` / `build` / `start` | פיתוח / בנייה (כולל בניית service worker) / הרצה |
| `npm run setup` | הכנת סביבת פיתוח |
| `npm run db:generate` | יצירת SQL של מיגרציה מהסכמה |
| `npm run db:migrate` | הרצת מיגרציות (pg או PGlite) |
| `npm run db:seed` / `db:reset` / `db:studio` | seed (מדולג בפרודקשן) / איפוס / Drizzle Studio |
| `npm run catalog:import [-- <dir>]` | ייבוא `catalog/data/*.json` (אידמפוטנטי) |
| `npm run db:seed-demo -- <email>` | טעינת משק הבית לדוגמה למשתמש קיים (גם מול מסד בענן) |
| `npm run db:reset-demo` | יצירה או איפוס של חשבון הדמו ונתוניו |
| `npm run db:dedupe-tasks` | ניקוי משימות מערכת כפולות |
| `npm run vapid:generate` | יצירת מפתחות VAPID |
| `npm run icons` | יצירת אייקוני PWA |
| `npm run typecheck` / `lint` / `test` / `check` | בדיקות סטטיות ויחידה |
| `npm run test:e2e` | Playwright |

## בדיקות

```bash
npm run check        # typecheck + lint + unit (Vitest)
npm run test:e2e     # Playwright: מובייל (390x844) ודסקטופ, כולל בדיקות נגישות axe לכל המסלולים
```

אל תריצו e2e או בדיקות DB בזמן ש-`next dev` רץ באותה תיקייה.

## צינור הקטלוג (crawl, extract, verify, import)

```bash
cd tools/scrape
npm install
npm run install:browser     # פעם אחת (Playwright chromium)

# 1. איסוף: בדיוק הרשימה הסגורה, בקצב 1 בקשה / 3 שניות
node src/crawl.mjs --targeted-list targeted-urls.txt --override-robots-for-list
# (אופציונלי) גילוי כתובות מדפי אינדקס אל הרשימה:
node src/crawl.mjs --discover-targeted-list targeted-urls.txt --override-robots-for-list

# 2. חילוץ: הטקסט נשמר ב-catalog/sources/text וב-manifest.json.
#    כתיבת catalog/data/<area>.json נעשית רק מתוך הקבצים השמורים (ראו catalog/schema/README.md), עם verified:false

# 3. אימות: סכמה, ציטוט מילולי, סכומים בתוך הציטוט
npm run verify

# 4. ייבוא למסד (משורש הפרויקט)
cd ../..
npm run catalog:import
```

בדיקת שינויים במקורות (רק על הרשימה):

```bash
cd tools/scrape
node src/crawl.mjs --targeted-list targeted-urls.txt --override-robots-for-list --check
```

שינויים נרשמים ב-`catalog/sources/changes.json` ומוצגים ב-`/admin/sources`.

## פריסה (Vercel + Neon), כך האתר החי רץ

1. **קוד:** מאגר GitHub מחובר לפרויקט Vercel. כל דחיפה ל-`main` נפרסת אוטומטית.
2. **משתני סביבה:** מוגדרים ב-Vercel (Project Settings → Environment Variables):
   - `DATABASE_URL`
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL`
   - `FILE_ENCRYPTION_KEY`
   - `CRON_SECRET`
   - `BLOB_READ_WRITE_TOKEN` (נוצר עם חיבור ה-Blob)
   - `SMTP_*`
   - `DEMO_MODE`

   אחרי שינוי משתנה: Redeploy.
3. **מיגרציות וקטלוג:** מריצים מהמחשב המקומי מול Neon:

   ```bash
   DATABASE_URL=... npm run db:migrate
   DATABASE_URL=... npm run catalog:import
   ```
4. **Cron:** מוגדר ב-`vercel.json`. בתוכנית Hobby כל משימה רצה פעם ביום.

פירוט מלא: `docs/operations.md` ("פריסה ב-Vercel + Neon") ו-`docs/SYSTEM-OVERVIEW.he.md`.

## פריסה (Docker)

1. צרו `.env.production` (לא נכלל ב-git ולא נכנס לתמונה) לפי `.env.example`, ולפחות:

```bash
BETTER_AUTH_SECRET=...        # node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
BETTER_AUTH_URL=https://your.domain
FILE_ENCRYPTION_KEY=...       # node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
CRON_SECRET=...               # 24+ תווים
POSTGRES_PASSWORD=...
# אופציונלי: ANTHROPIC_API_KEY, SMTP_*, VAPID_*
```

2. הרצה:

```bash
docker compose --env-file .env.production up -d --build
docker compose logs -f app
```

ה-entrypoint (`docker/entrypoint.sh`) מריץ `npm run db:migrate`, ואם `IMPORT_CATALOG=true` (ברירת מחדל ב-compose) גם `npm run catalog:import`, ואז מפעיל את השרת. כשל במיגרציה עוצר את הקונטיינר. שום סוד לא נאפה בתמונה.

הערות:

- **דרישות סביבה בפרודקשן** (`NODE_ENV=production`, לא בזמן `next build`): חובה `DATABASE_URL` (האפליקציה מסרבת לרדת בשקט ל-PGlite), `FILE_ENCRYPTION_KEY` ו-`BETTER_AUTH_URL` מפורש. אם `SMTP_HOST` או מפתחות VAPID חסרים תודפס אזהרה אחת בלוג (מיילים / Web Push לא יעבדו).
- **בדיקת בריאות**: `GET /api/health` (ללא הזדהות) מריץ `select 1` ומחזיר `{"status":"ok","db":"ok"}` או 503, עם `Cache-Control: no-store` וללא פרטים רגישים. ה-`HEALTHCHECK` ב-Dockerfile משתמש בו.
- **יומן ביקורת של הפלטפורמה**: פעולות מנהל / עורך תוכן נרשמות בטבלה `platform_audit_log` (מי, תפקיד, פעולה, ישות, לפני/אחרי, מתי). אימות זכות שומר `entitlements.verified_by/verified_at`, ושינוי תוכן מאפס אותם. הקובץ הישן `data/admin-audit.jsonl` מיובא פעם אחת בהרצת `db:migrate` ונשאר כ-`.imported`.
- **PDF מאוחד בעברית**: דף הסיכום בראש ה-PDF נכתב בעברית מימין לשמאל בגופן Noto Sans Hebrew (רישיון SIL OFL 1.1, הקבצים והרישיון ב-`src/server/pdf/fonts`, דרך `@pdf-lib/fontkit`). מספרים ותאריכים נשארים משמאל לימין.
- **Postgres בפרודקשן**: מגדירים `DATABASE_URL`. PGlite מתאים רק לפיתוח ולהדגמה.
- התמונה רצה כמשתמש `node` (לא root). `/app/data` הוא volume (העלאות מוצפנות ב-`data/uploads`).
- יש להציב reverse proxy עם TLS לפני האפליקציה (HSTS מוגדר באפליקציה).
- **אזור ענן**: מדובר במידע רפואי ורגיש. האתר החי רץ כרגע בפרנקפורט (האזור הקרוב ביותר שזמין ב-Vercel וב-Neon). לפני מידע אמיתי מומלץ לשקול אזור ישראלי או אחסון מקומי.
- **גיבויים**: גבו את Postgres ואת ה-volume של ההעלאות יחד (ראו `docs/operations.md`) ובדקו שחזור מדי פעם.
- **איבוד `FILE_ENCRYPTION_KEY` = כל הקבצים שהועלו לא ניתנים לקריאה, ללא דרך שחזור.** שמרו עותק במנהל סודות נפרד מהגיבויים. אין כרגע רוטציית מפתח: החלפת המפתח בלי פענוח והצפנה מחדש תשבור גישה לקבצים קיימים.

## אבטחה ופרטיות

- בידוד דיירים: כל פונקציית DAL מקבלת הקשר (`userId, householdId, role`) ומסננת לפי `householdId`; יש בדיקות בידוד.
- כותרות אבטחה (CSP, frame-ancestors none, HSTS, Referrer-Policy, Permissions-Policy), CSRF של Better Auth, הגבלת קצב לנקודות הזדהות.
- קבצים מוצפנים במנוחה. הפעלת `ANTHROPIC_API_KEY` שולחת תוכן קבלות ל-Anthropic: יש לעדכן את מדיניות הפרטיות ולקבל הסכמה מתאימה.
- **תיקון 13 לחוק הגנת הפרטיות**: זהו מידע בעל רגישות מיוחדת (רפואי). שקלו: רישום/דיווח מאגר, מינוי ממונה הגנת פרטיות לפי הצורך, מדיניות פרטיות ברורה, מזעור נתונים, תיעוד אבטחה ונוהל אירוע (ראו `docs/operations.md`). אין בכך ייעוץ משפטי; התייעצו עם יועץ.
- זכויות נושא המידע: ייצוא נתונים (`/api/export`) ומחיקת נתונים זמינים באפליקציה.

## הסרת כניסת המנהל הזמנית לפני פרודקשן

הכניסה נחסמת אוטומטית כש-`NODE_ENV=production`, אך יש להסירה לחלוטין:

1. מחקו `src/app/api/dev-admin`, `src/server/dev-admin.ts`, `src/server/dev-admin-user.ts`, `src/server/dev-admin.test.ts`.
2. הסירו את כפתור הכניסה (`src/app/(auth)/login/page.tsx`, `login-form.tsx`) ואת `src/components/shared/dev-admin-banner.tsx` ושימושיו (`app-shell.tsx`, `src/app/(app)/layout.tsx`, `settings/security/page.tsx`).
3. נקו הפניות ב-`src/server/session.ts` (`isDevAdmin`), `src/server/actions/data.ts` ו-`src/env.ts` (`DEV_ADMIN_LOGIN`).
4. הסירו את שלב ה-seed של המנהל ב-`scripts/db-seed.ts`, את `DEV_ADMIN_LOGIN` מ-`scripts/setup.mjs` ומ-`.env.example`.
5. עדכנו את `e2e/helpers.ts` (`loginAsDevAdmin`) והבדיקות התלויות בו.
6. צרו מנהל אמיתי: הרשמה ואז שינוי `user.role` ל-`admin` במסד.

## פתרון תקלות

- **נתיב עם עברית + Node 24**: כשל ב-`fs.rmSync` / בנייה בתיקייה עם שם בעברית. העבירו את הפרויקט לנתיב ASCII או הריצו דרך Docker.
- **שרת פיתוח אחד לכל תיקייה**: שני `next dev` באותה תיקייה מתנגשים (נעילת `.next`).
- **PGlite הוא תהליך יחיד**: אל תריצו שני תהליכי Node על אותה תיקיית `data/pglite`. עצרו את `npm run dev` לפני `db:migrate` / `db:seed` / `db:reset`.
- `Invalid environment configuration`: חסר `BETTER_AUTH_SECRET` (32+ תווים) או `FILE_ENCRYPTION_KEY` תקין. הריצו `npm run setup`.
- `Invalid production environment configuration` / `DATABASE_URL is required in production`: בפרודקשן חובה `DATABASE_URL`, `FILE_ENCRYPTION_KEY`, `BETTER_AUTH_URL`.
- `/api/health` מחזיר 503: המסד לא עונה (בדקו `DATABASE_URL`, `docker compose ps`).
- `/api/cron/*` מחזיר 503: `CRON_SECRET` לא הוגדר; 401: סוד שגוי.
