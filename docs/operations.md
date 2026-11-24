# מדריך תפעול (Runbook)

## משימות יומיות והתראות

- המתזמן הפנימי (node-cron, Asia/Jerusalem): משימות יומיות ב-07:00 (יצירת התראות, תזכורות למועדים), שליחת התראות ממתינות כל 15 דקות.
- בהרצה ממספר מופעים: `DISABLE_SCHEDULER=true` בכולם וקריאה מ-cron חיצוני (מופע אחד בלבד מפעיל):

```bash
curl -fsS -X POST https://YOUR_HOST/api/cron/daily   -H "x-cron-secret: $CRON_SECRET"   # 07:00
curl -fsS -X POST https://YOUR_HOST/api/cron/deliver -H "x-cron-secret: $CRON_SECRET"   # כל 15 דקות
```

- 503 = `CRON_SECRET` חסר או קצר מ-24 תווים; 401 = סוד שגוי.
- בדיקת פעילות: בלוג האפליקציה מופיעות שורות `[scheduler] daily jobs: ...` ו-`[scheduler] started ...`.

```bash
docker compose logs --since 24h app | grep scheduler
```

- משלוח התראות: דוא"ל דרך SMTP (בלי `SMTP_HOST` לא נשלח דוא"ל אמיתי), פוש דרך VAPID. אם התראות לא מגיעות: בדקו משתני SMTP/VAPID, לוגים של `deliver`, ושמנוי הפוש של המשתמש פעיל. שינוי מפתחות VAPID מבטל מנויים קיימים.

## עדכון שנתי של הקטלוג (תעריפי ינואר)

1. גבו את המסד (ראו להלן).
2. איסוף מחדש של הרשימה הסגורה (קצב 1 בקשה / 3 שניות):

```bash
cd tools/scrape
node src/crawl.mjs --targeted-list targeted-urls.txt --override-robots-for-list --check   # דוח שינויים בלבד
node src/crawl.mjs --targeted-list targeted-urls.txt --override-robots-for-list           # שמירת התוכן החדש
```

3. עדכנו `catalog/data/<area>.json` רק לפי הטקסט השמור (`catalog/sources/text`): סכומים וציטוטים מילוליים, `verified: false`. סכום שלא פורסם: `amount: null`.
4. אימות: `npm run verify` (בתוך `tools/scrape`) חייב לעבור ללא שגיאות.
5. ייבוא: `npm run catalog:import` או הפעלה מחדש של הקונטיינר עם `IMPORT_CATALOG=true`. הקוד של זכאות (`code`) לעולם לא משתנה.
6. אישור אנושי של כל רשומה (`verified`) בממשק הניהול `/admin/catalog`.

## בדיקת שינויי מקורות ב-`/admin/sources`

1. הריצו `--check` על הרשימה (ראו לעיל) תקופתית (למשל שבועית).
2. ב-`/admin/sources` עברו על המקורות ששונו (hash שונה מזה שבציטוט).
3. לכל שינוי: קראו את הטקסט החדש, קבעו אם הציטוט והסכום עדיין נכונים. אם כן, סמנו כנסקר. אם לא, עדכנו את הרשומה (ציטוט חדש + `content_sha256`), הריצו verify וייבוא.
4. רשומה שמקורה השתנה ולא נבדקה אינה מסומנת כמאומתת.

## גיבוי ושחזור

יש לגבות יחד את Postgres ואת תיקיית ההעלאות (אותו חותמת זמן). הקבצים מוצפנים: בלי `FILE_ENCRYPTION_KEY` הגיבוי חסר ערך, לכן שמרו את המפתח בנפרד ובמנהל סודות.

```bash
# גיבוי
docker compose exec -T db pg_dump -U zchuyot -d zchuyot -Fc > backup-$(date +%F).dump
docker compose run --rm --no-deps -v "$PWD":/backup --entrypoint sh app -c "tar czf /backup/uploads-$(date +%F).tgz -C /app/data uploads"

# שחזור (על מערכת עצורה)
docker compose stop app
docker compose exec -T db pg_restore -U zchuyot -d zchuyot --clean --if-exists < backup-YYYY-MM-DD.dump
docker compose run --rm --no-deps -v "$PWD":/backup --entrypoint sh app -c "tar xzf /backup/uploads-YYYY-MM-DD.tgz -C /app/data"
docker compose start app
```

- אם הגיבוי של מסד מנוהל (RDS וכד'): הפעילו PITR והצפנה, באזור ישראלי.
- בדקו שחזור לסביבת בדיקה לפחות אחת לרבעון.
- הערה: אם משתמשים ב-PGlite (הדגמה בלבד), עצרו את האפליקציה וגבו את `data/pglite` בעותק קבצים.

## צ'קליסט אירוע (אבטחה / זמינות)

1. **הכלה**: עצרו גישה אם יש חשד לדליפה (`docker compose stop app` או חסימה ב-proxy). שמרו לוגים וגיבוי לצורכי חקירה.
2. **הערכה**: אילו משקי בית / סוגי נתונים נחשפו? האם קבצים (מוצפנים) או רק מסד? האם המפתח (`FILE_ENCRYPTION_KEY`, `BETTER_AUTH_SECRET`) נחשף?
3. **סיבוב סודות**: `BETTER_AUTH_SECRET` (מנתק את כל ההתחברויות), `CRON_SECRET`, סיסמת SMTP, מפתח Anthropic, מפתחות VAPID, סיסמת Postgres. שינוי `FILE_ENCRYPTION_KEY` דורש פענוח והצפנה מחדש של כל הקבצים לפני החלפה, אחרת הם ייאבדו.
4. **תיקון והחזרה לפעולה**: תקנו, עדכנו תמונה, `docker compose up -d --build`, וודאו מיגרציות ובדיקת בריאות.
5. **דיווח**: אירוע אבטחה חמור במאגר מידע רגיש מחייב דיווח לרשות להגנת הפרטיות (בהתאם לתיקון 13 ולתקנות אבטחת מידע) ועדכון נושאי המידע לפי הצורך. התייעצו עם יועץ משפטי/ממונה פרטיות על המועדים.
6. **תחקיר**: תיעוד, שורש הבעיה, פעולות מניעה.
7. **אי זמינות**: בדקו `docker compose ps` (health של `db` ו-`app`), `docker compose logs app`, מקום פנוי בדיסק, חיבור ל-DB, והאם המיגרציה נכשלה בעלייה.

## בדיקת בריאות ומשתני סביבה בפרודקשן

- `GET /api/health`: ציבורי, מריץ `select 1`. 200 `{"status":"ok","db":"ok"}`; 503 `{"status":"error","db":"error"}` כשהמסד לא זמין (שגיאה מפורטת לעולם לא מוחזרת). `Cache-Control: no-store`. ה-`HEALTHCHECK` של התמונה וניטור חיצוני צריכים לפנות אליו.
- בפרודקשן האפליקציה נכשלת בעלייה אם חסרים `DATABASE_URL` (אין נפילה שקטה ל-PGlite), `FILE_ENCRYPTION_KEY` (64 hex) או `BETTER_AUTH_URL`. חסרי `SMTP_HOST` / VAPID מדפיסים אזהרה אחת בלבד.
- `IMPORT_CATALOG` (ברירת מחדל `true` ב-compose): ייבוא קטלוג אידמפוטנטי בכל עלייה. `CRON_SECRET` (24+ תווים) נדרש לנקודות `/api/cron/*`. `DISABLE_SCHEDULER=true` כשמריצים cron חיצוני או כמה מופעים.

## יומן ביקורת של הפלטפורמה

- טבלת `platform_audit_log` (ללא קשר למשק בית): `actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `details` (jsonb עם `before`/`after`), `at`. נכתבת בכל פעולת מנהל (עריכת זכות, תעריף, אימות, סטטוס, תפקידי משתמשים, בדיקת מקורות, ייבוא קטלוג).
- `entitlements.verified_by` / `verified_at`: מי ומתי אימת. עריכת תוכן, הוספה או סגירה של תעריף, וייבוא שמשנה תוכן מאפסים אימות ושני השדות. ייבוא ללא שינוי לא נוגע בהם.
- מיגרציה `0003_workable_misty_knight`. בהרצת `npm run db:migrate` נקלט פעם אחת הקובץ הישן `data/admin-audit.jsonl` (שורות פגומות מדולגות; הקובץ מוחלף ל-`.imported`) ו-`verified_by/at` מושלמים מהאימות האחרון.
- שאילתה לדוגמה: `select at, actor_user_id, action, entity_id from platform_audit_log order by at desc limit 50;`

## PDF מאוחד: גופן עברי ורישיון

דף הסיכום בראש ה-PDF המאוחד (`/api/submissions/pdf`) מציג בעברית, מימין לשמאל: כותרת "סל הגשה — ספק — חודש", טבלת קבלות (תאריך, מספר קבלה, סכום, עמוד) וסה"כ. הגופן **Noto Sans Hebrew** (Regular + Bold, מ-`notofonts/notofonts.github.io`) תחת רישיון **SIL Open Font License 1.1**; הגופנים וקובץ הרישיון (`OFL.txt`) נמצאים ב-`src/server/pdf/fonts` ונכללים בתמונה דרך `COPY src`. אסור למכור את הגופן לבדו או למחוק את הרישיון. הספרות והלטינית משתמשות ב-Helvetica (בגופן העברי אין גליפים לטיניים). סידור ויזואלי של שורות מתבצע ב-`src/server/pdf/bidi.ts`.

## פריסה ב-Vercel + Neon

האפליקציה רצה ב-Vercel כפונקציות serverless (אזור `fra1`, Node 24) מול Postgres ב-Neon וקבצים ב-Vercel Blob. אין שם דיסק קבוע (רק `/tmp`, זמני) ואין תהליך שרץ ברקע.

### משתני סביבה (Project Settings → Environment Variables)

| משתנה | הערה |
|---|---|
| `DATABASE_URL` | מחרוזת החיבור **המאוגדת** (pooled, המארח מכיל `-pooler`) של Neon, עם `?sslmode=require`. מגיע אוטומטית מאינטגרציית Neon. |
| `BETTER_AUTH_SECRET` | 32+ תווים. |
| `BETTER_AUTH_URL` | כתובת ה-https הציבורית של הפריסה (למשל הדומיין של הפרודקשן). |
| `FILE_ENCRYPTION_KEY` | 64 hex. אותו מפתח לכל הסביבות שחולקות את אותו Blob store; בלעדיו הקבצים אבודים. |
| `BLOB_READ_WRITE_TOKEN` | נוסף אוטומטית כשמחברים Blob store (גישה `private`) לפרויקט. בוחר אוטומטית את אחסון ה-Blob. |
| `CRON_SECRET` | 24+ תווים. Vercel שולח אותו ב-`Authorization: Bearer` לכל קריאת cron. |
| `SMTP_*`, `VAPID_*`, `ANTHROPIC_API_KEY` | כמו בכל פרודקשן (ראו `.env.example`). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | אופציונלי: "כניסה עם Google". הכפתור מופיע רק כששניהם מוגדרים. ראו "כניסה עם Google" למטה. |

- `VERCEL` מוגדר אוטומטית על ידי Vercel: המתזמן הפנימי (node-cron) לא עולה, בדיקת המקורות מושבתת ויומן הדוא"ל של פיתוח נכתב לקונסול בלבד.
- `STORAGE_DRIVER` לא נדרש ב-Vercel (הטוקן בוחר Blob). `STORAGE_DRIVER=local` נדחה ב-Vercel עם הודעת שגיאה ברורה, וכך גם פרודקשן בלי אחסון מוגדר: קבצים לעולם לא נכתבים בשקט לדיסק זמני.
- אחסון: כל קובץ מוצפן (AES-256-GCM, `FILE_ENCRYPTION_KEY`) לפני ההעלאה ונשמר כ-`uploads/<xx>/<id>.enc` עם גישה פרטית. כתובות Blob לא נחשפות ללקוח; ההורדה עוברת תמיד דרך `/api/files/[id]` המאומת.
- מסד: ב-Vercel כל מופע מחזיק pool קטן (`max: 5`, ניתוק חיבור סרק אחרי 10 שניות); ה-pooler של Neon מרכז אותם. PGlite לא נטען ולא נארז בפריסה.

### כניסה עם Google (אופציונלי)

חלופה חינמית לאימות במייל: Google כבר אימתה את כתובת המייל, ולכן משתמש שנכנס עם Google נחשב מאומת (לפי `email_verified` של Google). הכניסה במייל+סיסמה ובקוד חד-פעמי נשארת כמו שהיא.

1. ב-[Google Cloud Console](https://console.cloud.google.com/) בוחרים (או יוצרים) פרויקט.
2. **APIs & Services → OAuth consent screen**: סוג External, שם האפליקציה, מייל תמיכה, דומיין `zchuyot-app.vercel.app`. ההרשאות (scopes) הנדרשות הן רק `openid`, `email`, `profile`. כל עוד המסך במצב Testing רק משתמשי בדיקה שהוגדרו שם יכולים להיכנס; כדי לפתוח לכולם לוחצים **Publish app**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**, סוג **Web application**.
   - **Authorized JavaScript origins**: `https://zchuyot-app.vercel.app`, `http://localhost:3000`
   - **Authorized redirect URIs** (בדיוק כך):
     - `https://zchuyot-app.vercel.app/api/auth/callback/google`
     - `http://localhost:3000/api/auth/callback/google`
   - דומיין נוסף (למשל דומיין מותאם או Preview קבוע) צריך גם הוא `<BETTER_AUTH_URL>/api/auth/callback/google`. כתובת ה-callback נבנית מ-`BETTER_AUTH_URL`, ולכן היא חייבת להתאים לו.
4. מעתיקים את ה-Client ID וה-Client secret ל-`GOOGLE_CLIENT_ID` ו-`GOOGLE_CLIENT_SECRET` (ב-Vercel: Project Settings → Environment Variables, ואז Redeploy; מקומית: `.env.local`). הסוד נשאר בשרת בלבד; הדפים מקבלים רק "מוגדר/לא מוגדר".

התנהגות:
- משתמש חדש מקבל משק בית אישי באותו hook כמו הרשמה במייל (`databaseHooks.user.create` ב-`src/server/auth.ts`) ומגיע ל-`/onboarding`, או ל-`next` (למשל הזמנה ב-`/invite`).
- משתמש קיים שנרשם במייל+סיסמה **ואימת את המייל**, ונכנס עם Google עם אותו מייל, מחובר לאותו חשבון (account linking, בלי `trustedProviders`: החיבור מסתמך על `email_verified` של Google).
- אם החשבון הקיים עם סיסמה **לא אומת**, החיבור נדחה (הגנה מפני השתלטות: מישהו שנרשם מראש עם המייל של אדם אחר והסיסמה שלו הייתה ממשיכה לעבוד). שתי שכבות: השער המובנה של Better Auth (`requireLocalEmailVerified`, ברירת מחדל ב-1.7) וה-hook `databaseHooks.account.create.before` (`blockUnverifiedCredentialLink` ב-`src/server/google-auth.ts`). המשתמש חוזר ל-`/login` עם ההודעה "כבר קיים חשבון עם המייל הזה שלא אומת. אפשר להיכנס עם מייל וסיסמה." ויכול לאמת את המייל בקוד (או בכניסה עם קוד חד-פעמי, שמאמתת אותו) ואז להיכנס גם עם Google.
- כשהזרימה נכשלת (ביטול, שגיאה) חוזרים ל-`/login` או ל-`/register` עם `?error=...` ומוצגת הודעה בעברית.
- בלי שני המשתנים הספק לא נרשם והכפתורים לא מוצגים (כך רצות גם בדיקות ה-e2e).

#### מצב "Google בלבד" (`AUTH_GOOGLE_ONLY=true`)

- נכנסים ונרשמים **רק** עם Google. במסכי הכניסה וההרשמה אין טופס מייל/סיסמה, ו-`/verify`, `/forgot-password`, `/reset-password` מפנים ל-`/login`.
- השרת חוסם את כל מסלולי המייל של Better Auth (כניסה והרשמה בסיסמה, קודים חד-פעמיים, איפוס סיסמה) ב-hook ה-before (`src/server/auth-mode.ts`). החריג היחיד: `/sign-in/email` עם כתובת הדמו, שמשמש את `/api/demo-login` בצד השרת.
- עם `DEMO_MODE=true` כפתור "כניסת דמו" נשאר, וההרשמה (דרך Google) פתוחה.
- נכנס לתוקף רק כששני משתני ה-`GOOGLE_*` מוגדרים, כדי שמפתח חסר לא ינעל את כולם בחוץ.
- הזמנת מלווים: במקום מייל נוצר קישור להעתקה או לשליחה בוואטסאפ.
- מחיקת חשבון/משק בית למשתמש בלי סיסמה: במקום קוד במייל נדרשת כניסה עם Google ב-10 הדקות האחרונות.
- `CONTACT_EMAIL` (אופציונלי): כתובת יצירת הקשר שמוצגת בדפים הציבוריים `/privacy` ו-`/terms`.

### מיגרציות וייבוא קטלוג (מהמחשב המקומי)

ב-Vercel אין entrypoint שמריץ מיגרציות, לכן מריצים אותן מקומית מול Neon לפני פריסה שמשנה סכמה (מומלץ מחרוזת החיבור **הישירה**, בלי `-pooler`):

```bash
DATABASE_URL='postgres://...neon.tech/neondb?sslmode=require' npm run db:migrate
DATABASE_URL='postgres://...neon.tech/neondb?sslmode=require' npm run catalog:import
```

ערך שמועבר בסביבה גובר על `.env.local`. אפשר גם לשים את `DATABASE_URL` ב-`.env.local` זמנית (ולהחזיר אחר כך, כי בלי PGlite שרת הפיתוח יעבוד מול Neon). לא מדפיסים ולא מתעדים את המחרוזת.

ייבוא הקטלוג מתוך הממשק (`/admin/sources` → ייבוא) עובד גם ב-Vercel: `catalog/data` ו-`catalog/sources/manifest.json` (וגם `catalog/sources/text` לצפייה בתמונות המקור) נארזים לפונקציה דרך `outputFileTracingIncludes` ב-`next.config.ts`. עדכון הקטלוג עצמו נעשה ב-git ודורש פריסה מחדש.

### Cron ב-Vercel (`vercel.json`)

| נתיב | לוח זמנים (UTC) | מה רץ |
|---|---|---|
| `/api/cron/daily` | `0 5 * * *` (07:00/08:00 שעון ישראל) | משימות יומיות + שליחת התראות ממתינות |
| `/api/cron/deliver` | `10 5 * * *` | שליחת התראות ממתינות |

- Vercel קורא ב-GET עם `Authorization: Bearer $CRON_SECRET`; הנתיבים מקבלים GET ו-POST, ו-`x-cron-secret` ממשיך לעבוד. כל דבר אחר מקבל 401 (או 503 בלי `CRON_SECRET`).
- **מגבלת Hobby**: כל cron לכל היותר פעם ביום, והשעה המדויקת לא מובטחת (בתוך אותה שעה). לכן התראות שנוצרות במהלך היום נשלחות רק בריצה היומית הבאה, ולא כל 15 דקות כמו ב-Docker. בתוכנית Pro אפשר לשנות את `/api/cron/deliver` ל-`*/15 * * * *`.
- בדיקה ידנית: `curl -fsS https://YOUR_HOST/api/cron/deliver -H "Authorization: Bearer $CRON_SECRET"`. היסטוריה ולוגים: Project → Settings → Cron Jobs.

### מה לא זמין ב-Vercel

- **בדיקת שינויי מקורות** (`/admin/sources` → "בדיקת שינויים במקורות"): מפעילה את הסורק (`tools/scrape`) כתהליך בן ושומרת סטטוס ויומן בדיסק. ב-Vercel הכפתור מחזיר "בדיקת המקורות זמינה רק בהרצה מקומית של המערכת." מריצים אותה מקומית (או ב-Docker) מול אותו מסד, או ב-CLI כמתואר לעיל, ומייבאים את התוצאה.
- **ייבוא חד-פעמי של `data/admin-audit.jsonl`** (חלק מ-`db:migrate`) רלוונטי רק להתקנות ישנות עם דיסק; יומן הביקורת עצמו נשמר במסד.
- גיבוי: ב-Neon משתמשים ב-PITR/branches; קבצי Blob מגובים רק יחד עם `FILE_ENCRYPTION_KEY`.

### Docker

ללא שינוי: התמונה מגדירה `STORAGE_DRIVER=local` (נפח `/app/data`), ה-entrypoint מריץ מיגרציות וייבוא, והמתזמן הפנימי פועל כרגיל. הרצת פרודקשן מחוץ ל-Docker (למשל `npm start` על שרת) דורשת עכשיו `STORAGE_DRIVER=local` או `BLOB_READ_WRITE_TOKEN` במפורש.
