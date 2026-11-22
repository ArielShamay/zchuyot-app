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
