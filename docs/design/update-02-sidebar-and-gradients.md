# עדכון עיצוב 02: תפריט צד צף ושכבות גוונים בכל המערכת

המסמך הזה מעדכן את `docs/design/redesign-spec.md`. במקרה של סתירה, **המסמך הזה גובר**.

סקיצת המקור: `docs/design/mockups/sidebar-floating.html`. זו סקיצה מקנבס עיצוב, לקריאה כמפרט ולא להעתקה.

היקף: שינוי מראה בלבד. לא משנים לוגיקה, נתונים, טקסטים, `data-testid` או התנהגות.

---

## חלק א: תפריט הצד החדש (מחליף את סעיף 3 במפרט הקודם, בגרסת המחשב)

הפס הצר (112px, אייקון מעל תווית) **יוצא לגמרי**. במקומו נכנס פאנל צף:

### המבנה

- **רקע האפליקציה** (מאחורי הפאנל והתוכן) מקבל את המשטח `surface-canvas` (ראו חלק ב).
- **הפאנל:**
  - רוחב 256px, `margin: 16px` מכל הצדדים חוץ מהצד הפונה לתוכן (שם 0), ורדיוס 22px.
  - רקע: המשטח `surface-sidebar` (חלק ב).
  - צל: `0 12px 32px rgba(16,44,104,.22), inset 0 1px 0 rgba(255,255,255,.10)`.
  - ריפוד `20px 14px`, בתוך `flex-col`.
  - הפאנל **לא** sticky ובלי `100vh`. הוא נמתח לגובה התוכן, או `position: sticky; top: 16px; height: calc(100dvh - 32px)` עם גלילה פנימית. עדיף ה-sticky.
- **אזור התוכן:** פאנל לבן עם `margin: 16px`, רדיוס 22px, `overflow: hidden` וצל `0 4px 18px rgba(16,44,104,.06)`. בתוכו הסרגל העליון ואז `<main>`.

### לוגו

- ריבוע 38px, רדיוס 12px, משטח `surface-logo`, ובתוכו אייקון מגן בצבע `#0B1155`.
- לידו "זכויות" בגודל 20px bold לבן.

### קבוצות ופריטים

- **כותרות הקבוצות:** 12px semibold, צבע `#C3CDF5`, ריווח `16px 12px 6px`.
- **סדר הקבוצות:**

  | קבוצה | פריטים |
  |---|---|
  | ראשי | בית, בקשות, קבלות, סל הגשה חודשי, כסף, תלושים |
  | המידע שלי | זכויות, מסמכים, ספקים, משפחה |
  | מעקב | משימות, בירורים |
  | ניהול (רק כש-`showAdmin`) | ניהול, קטלוג, מקורות רשמיים, משתמשים |

- **פריט:**
  - `height: 42px`, `padding: 0 14px`, רדיוס 21px (גלולה) ו-`gap: 12px`.
  - אייקון lucide בגודל 20px (stroke 1.8) **ליד** התווית, לא מעליה. התווית 15px.
- **מצבי פריט:**

  | מצב | עיצוב |
  |---|---|
  | רגיל | טקסט `#E3E7FF`, משקל 400 |
  | hover | רקע `rgba(255,255,255,.08)` |
  | פעיל (`aria-current="page"`) | משטח `surface-nav-active` (חלק ב), טקסט `#283194`, משקל 700 |
  | פוקוס | טבעת `outline: 3px solid #00AAE0; outline-offset: 2px` |

- **מונה** (למשל ליד "סל הגשה חודשי" או "משימות", רק כשיש נתון אמיתי): גלולה 22px עם `margin-inline-start: auto`, משטח `surface-badge-cyan`, טקסט `#0B1155` במשקל 700 ובגודל 12px.

### כרטיס משתמש (בתחתית, `margin-top: auto`)

- רקע `rgba(11,17,85,.36)` עם `inset 0 0 0 1px rgba(255,255,255,.10)`, רדיוס 16px וריפוד 10px.
- בתוכו:
  - אווטאר לבן 38px עם האות הראשונה בצבע `#283194`.
  - שם המשתמש 15px semibold, ומתחתיו התפקיד ("בעלים" / "עוזר", לפי הנתון הקיים) ב-13px בצבע `#C9D0F5`.
  - קישור "הגדרות" כאייקון בלבד, 36px, עם `aria-label`.
- מתג ערכת הנושא וכפתור היציאה עוברים לתפריט שנפתח מהכרטיס, או מופיעים כשני אייקונים נוספים בתוכו.

### הסרגל העליון

הסרגל העליון נשאר, בתוך פאנל התוכן:

- נשארים: שדה החיפוש, הפעמון וכפתור "הוספת קבלה".
- **יוצאים:** קישורי הקיצור (הם עכשיו בתפריט הצד) והאווטאר (עבר לכרטיס המשתמש).

### `config/nav.ts`

- מגדירים `sidebarGroups: { title: string; items: NavItem[] }[]` לפי הטבלה למעלה.
- `primaryNav` (הסרגל התחתון בנייד) **לא משתנה**.

### נייד

- אין שינוי במבנה: הסרגל התחתון נשאר.
- כותרת המסך העליונה בנייד מקבלת את המשטח `surface-hero`, ו-ה-+ המרכזי מקבל `surface-primary`.

---

## חלק ב: שכבות גוונים בכל משטח צבעוני

### העיקרון

כל משטח עם **רקע צבעוני** (כחולים, תכלת, ענבר, ירוק, צבעי סטטוס) מקבל "שכבות גוונים" ולא צבע אחיד. הצבע המקורי של המשטח הוא **הגוון הכהה ביותר**, והוא נמצא למעלה, בצד ה-start (ימין). משם הצבע מתבהר בהדרגה, דרך גוונים מאותה משפחה, לכיוון למטה ושמאלה. על זה מונחות שכבות דקות של אור:

1. **בסיס:** `linear-gradient(170deg, c0 0%, c1 34%, c2 68%, c3 100%)`, כש-`c0` הוא הצבע המקורי, ו-c1 עד c3 הם אותו גוון בהיר יותר בהדרגה.
2. **זוהר עליון:** `radial-gradient` בפינה העליונה-ימנית (start), בגוון קר ובהיר מהמשפחה (תכלת, לרוב).
3. **אור תחתון:** `radial-gradient` בפינה התחתונה-שמאלית (end), בגוון בהיר של אותה משפחה.
4. **ברק:** פס אור אלכסוני עדין: `linear-gradient(200deg, transparent 46%, rgba(255,255,255,a) 46%, transparent 78%)`.
5. **קו אור עליון:** `inset 0 1px 0 rgba(255,255,255,a)` בתוך ה-box-shadow.

**עוצמה לפי גודל המשטח:**

| דרגה | איפה | שכבות | אלפא |
|---|---|---|---|
| **L** | משטחים גדולים: תפריט צד, hero, כותרת נייד | 1–5 | מלאה |
| **M** | כרטיסים, תאי סטטוס, כרטיס "כסף בדרך" | בסיס, זוהר ואור תחתון, בלי ברק | בערך 60% |
| **S** | כפתורים, צ׳יפים, מונים, אווטאר, אריחי אייקון, לוגו | שני גוונים בלבד (c0 → c3) וקו אור עליון | |
| **XS** | נקודות סטטוס (≤14px), ריבועי צבע של קבוצה, קווי מתאר | צבע אחיד, בלי גוונים | |

**מה לא מקבל גוונים:** משטחים לבנים ואפורים ניטרליים (כרטיסים לבנים, כותרות טבלה `#F5F5F5`, שדות קלט). הם נשארים אחידים, כדי שהגוונים במשטחים הצבעוניים יבלטו ולא ייראו עמוסים.

**כלל ניגודיות (חובה):** כל טקסט חייב לעמוד ביחס 4.5:1 מול **הגוון הבהיר ביותר** שמתחתיו. כשהצבע המקורי כבר נמצא בדיוק על גבול הניגודיות מול הטקסט שלו (למשל ענבר `#A66811` עם טקסט לבן), הגוונים הולכים **לכיוון כהה יותר** ולא בהיר. זה מצוין ליד כל משטח כזה בטבלה למטה.

### הטמעה: `src/app/globals.css`

מגדירים כל משטח כ-utility של Tailwind v4 (`@utility`), כך שאפשר לכתוב `className="surface-sidebar"`. אלה הערכים המדויקים:

```css
/* ---------- L: משטחים גדולים ---------- */

/* תפריט הצד: נייבי שמתבהר לכחול */
@utility surface-sidebar {
  background:
    linear-gradient(200deg, rgba(255,255,255,0) 46%, rgba(255,255,255,.07) 46%, rgba(255,255,255,0) 78%),
    radial-gradient(120% 50% at 100% 0%, rgba(0,170,224,.34) 0%, rgba(0,170,224,0) 62%),
    radial-gradient(100% 48% at 0% 100%, rgba(110,155,219,.40) 0%, rgba(110,155,219,0) 72%),
    linear-gradient(170deg, #102C68 0%, #17408A 34%, #2254A3 68%, #2961B6 100%);
}

/* hero בבית, כותרת נייד, אזורי פתיחה בעמודים: תכלת שמתבהר ללבן-כחלחל */
@utility surface-hero {
  background:
    linear-gradient(200deg, rgba(255,255,255,0) 46%, rgba(255,255,255,.45) 46%, rgba(255,255,255,0) 78%),
    radial-gradient(70% 90% at 100% 0%, rgba(0,170,224,.16) 0%, rgba(0,170,224,0) 60%),
    radial-gradient(60% 80% at 0% 100%, rgba(184,189,247,.30) 0%, rgba(184,189,247,0) 70%),
    linear-gradient(170deg, #DDF0FA 0%, #E6F4FC 34%, #EFF8FD 68%, #F7FBFE 100%);
}

/* רקע האפליקציה מאחורי הפאנלים: עדין מאוד */
@utility surface-canvas {
  background:
    radial-gradient(60% 50% at 100% 0%, rgba(0,170,224,.08) 0%, rgba(0,170,224,0) 70%),
    linear-gradient(180deg, #E8EFF7 0%, #EEF3F9 45%, #F4F7FB 100%);
}

/* ---------- M: כרטיסים ותאים ---------- */

/* כרטיס "כסף בדרך" וכל כרטיס נייבי. טקסט משני עליו: #E3E7FF (לא #D6DBFF) */
@utility surface-navy {
  background:
    radial-gradient(90% 70% at 100% 0%, rgba(0,170,224,.22) 0%, rgba(0,170,224,0) 60%),
    radial-gradient(80% 70% at 0% 100%, rgba(110,155,219,.25) 0%, rgba(110,155,219,0) 70%),
    linear-gradient(170deg, #283194 0%, #2D3CA2 40%, #3249B0 75%, #3653B8 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12);
}

/* תאי סטטוס בטבלת הבקשות (variant="cell") */
@utility surface-status-neutral {   /* טקסט לבן */
  background: linear-gradient(170deg, #505050 0%, #585858 55%, #626262 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12);
}
@utility surface-status-info {      /* טקסט לבן */
  background:
    radial-gradient(80% 90% at 100% 0%, rgba(0,170,224,.25) 0%, rgba(0,170,224,0) 65%),
    linear-gradient(170deg, #265EB4 0%, #2A65BD 55%, #2E6CC6 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.15);
}
@utility surface-status-attention { /* טקסט לבן. הצבע על גבול הניגודיות, לכן הגוונים הולכים לכהה */
  background:
    radial-gradient(80% 90% at 100% 0%, rgba(255,166,61,.22) 0%, rgba(255,166,61,0) 60%),
    linear-gradient(170deg, #A66811 0%, #9C600E 55%, #8F570B 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12);
}
@utility surface-status-rust {      /* טקסט לבן. לסטטוסים needs_completion ו-rejected */
  background: linear-gradient(170deg, #A64C11 0%, #AB5116 55%, #B0561A 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12);
}
@utility surface-status-success {   /* טקסט #0B1155 */
  background:
    radial-gradient(80% 90% at 100% 0%, rgba(255,255,255,.25) 0%, rgba(255,255,255,0) 60%),
    linear-gradient(170deg, #45C18B 0%, #55C897 55%, #69D0A5 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.25);
}

/* ---------- S: רכיבים קטנים ---------- */

/* כפתור ראשי, ה-+ בנייד, מונה התראות */
@utility surface-primary {
  background: linear-gradient(170deg, #265EB4 0%, #2E6CC6 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.18);
}
/* hover של כפתור ראשי: אותו מעבר, כהה בדרגה */
@utility surface-primary-hover {
  background: linear-gradient(170deg, #1E4E9C 0%, #265EB4 100%);
}

/* אווטאר נייבי */
@utility surface-avatar {
  background: linear-gradient(170deg, #283194 0%, #3653B8 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.18);
}

/* לוגו, מונים בתפריט הצד (טקסט/אייקון #0B1155) */
@utility surface-logo {
  background: linear-gradient(170deg, #00AAE0 0%, #3CC4EF 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.35);
}
@utility surface-badge-cyan {
  background: linear-gradient(170deg, #00AAE0 0%, #3CC4EF 100%);
}

/* פריט פעיל בתפריט הצד: לבן עם נגיעת תכלת */
@utility surface-nav-active {
  background: linear-gradient(170deg, #FFFFFF 0%, #EEF6FD 100%);
  box-shadow: 0 2px 8px rgba(11,17,85,.18);
}

/* אריחי אייקון וצ׳יפים מידעיים (תכלת). אייקון #265EB4, טקסט #1E4A7D */
@utility surface-accent {
  background: linear-gradient(170deg, #D6EEFA 0%, #E8F6FD 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.7), inset 0 0 0 1px rgba(38,94,180,.06);
}
/* אריחים וצ׳יפים של "כדאי השבוע" (ענבר רך). טקסט/אייקון #7A4B0C */
@utility surface-attention-soft {
  background: linear-gradient(170deg, #FFEFD2 0%, #FFF7E8 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.7), inset 0 0 0 1px rgba(166,104,17,.08);
}
/* ירוק רך. טקסט #1F6B49 */
@utility surface-success-soft {
  background: linear-gradient(170deg, #DDF4E8 0%, #EEFAF3 100%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.7);
}
/* פריט נבחר במתג תצוגה (SegmentedChoice), צ׳יפים לבנים על hero */
@utility surface-selected {
  background: linear-gradient(170deg, #E2F2FB 0%, #F0F8FD 100%);
  box-shadow: inset 0 0 0 1px rgba(38,94,180,.12);
}
```

### מיפוי: איזה משטח הולך לאן

| איפה במערכת | עכשיו | משטח חדש |
|---|---|---|
| תפריט הצד (מחשב) | נייבי | `surface-sidebar` |
| רקע האפליקציה מאחורי הפאנלים | אחיד | `surface-canvas` |
| פס ה-hero בבית, כותרת המסך בנייד, אזורי פתיחה בעמודים | `#EAF6FC` | `surface-hero` |
| כרטיס "כסף בדרך" (`StatCard tone="navy"`) | `#283194` | `surface-navy` |
| כפתור ראשי (`Button` variant `default`) | `bg-primary` | `surface-primary`, ו-`hover:surface-primary-hover` |
| ה-+ המרכזי בסרגל התחתון | `bg-primary` | `surface-primary` |
| מונה ההתראות על הפעמון | `#265EB4` | `surface-primary` |
| אווטאר | `#283194` | `surface-avatar` |
| לוגו, מונים בתפריט הצד | `#00AAE0` | `surface-logo` / `surface-badge-cyan` |
| פריט פעיל בתפריט הצד | לבן | `surface-nav-active` |
| עיגולי אייקון בכפתורי הפעולה המהירה, אריחי אייקון בכרטיסים, `DeadlineChip` קרוב | `#DDF2FB` | `surface-accent` |
| אריח ו-צ׳יפ "כדאי השבוע", `tone="attention"` רך | `#FFF3DC` | `surface-attention-soft` |
| `tone="success"` רך | `success-soft` | `surface-success-soft` |
| פריט נבחר ב-`SegmentedChoice`, צ׳יפים על ה-hero | `#EAF6FC` / לבן | `surface-selected` |
| תאי סטטוס בטבלה: neutral / info / attention / rust / success | אחיד | `surface-status-*` בהתאמה |
| `ClaimStatusBadge` הרך (בתוך כרטיסים) | tone רך | המשטח הרך המתאים (`surface-accent`, `surface-attention-soft`, `surface-success-soft`). neutral נשאר אחיד |
| נקודות צבע, ריבועי קבוצה, פס הקבוצה בשורת טבלה | אחיד | **נשאר אחיד** (XS) |
| כרטיסים לבנים, כותרות טבלה, שדות קלט, תפריטים נפתחים | לבן / אפור | **נשאר אחיד** |

כל רכיב חדש שיקבל רקע צבעוני בעתיד צריך לקבל משטח לפי אותו עיקרון: הצבע שלו כגוון הכהה, ושלוש דרגות הבהרה. אם אין לו משטח מוגדר, מוסיפים `@utility` חדש באותה תבנית.

### מצב כהה (`.dark`)

- **אותם משטחים, עם ערכים כהים.** הצבע הבסיסי הכהה הוא `c0`, וההבהרה עד `c3` מתונה יותר. אלפא של הזוהר וה-ברק בערך 60% מהבהיר.
- `surface-sidebar` נשאר כמו שהוא, הוא כבר כהה.
- `surface-hero` במצב כהה: `linear-gradient(170deg, #12224A 0%, #172B58 50%, #1C3366 100%)`, עם זוהר תכלת באלפא 0.12.
- `surface-canvas` במצב כהה: `linear-gradient(180deg, #0B1530 0%, #0E1A3A 100%)`.
- **הטמעה:** בתוך כל `@utility` מוסיפים `.dark & { background: … }`, או מגדירים את הערכים כמשתני CSS שמתחלפים ב-`.dark`.
- **ניגודיות:** אותו כלל, מול הגוון הבהיר ביותר.

### כללים טכניים

- **לא** `background-attachment: fixed` ו**לא** אנימציה של הגוונים. יש מעבר צבע רק ב-hover של כפתורים, דרך `transition: filter 160ms` או החלפת המשטח.
- `@media (forced-colors: active)`: הדפדפן מסיר רקעים, וזה בסדר. לוודא שגבולות ופוקוס עדיין נראים.
- `@media print`: להחזיר צבעים אחידים (`background: <c0>`) או לבן.
- `surface-*` מחליף `bg-*` באותו אלמנט. לא לשלב את שניהם, כי ה-background מוחלף בכל מקרה.

---

## סדר עבודה ובדיקה

1. מוסיפים את כל ה-`@utility` ל-`globals.css`, כולל מצב כהה.
2. בונים את תפריט הצד הצף ואת פאנל התוכן ב-`app-shell.tsx`/`sidebar.tsx`, ומעדכנים את `config/nav.ts` (`sidebarGroups`). מסירים את הפס הישן ואת קישורי הקיצור מהסרגל העליון.
3. מחליפים את המשטחים לפי טבלת המיפוי, רכיב אחרי רכיב: `Button`, `StatCard`, `ClaimStatusBadge`/תא סטטוס, `SegmentedChoice`, `DeadlineChip`, `HomeActionCard`, הסרגל התחתון וה-hero.
4. מריצים `npm run check` ובדיקות e2e כולל axe. בדיקות ה-axe מחשבות ניגודיות מול הצבע הראשון שהן מוצאות, אבל צריך לבדוק ידנית או בצילום מסך שהטקסט קריא גם על הגוון הבהיר ביותר. ככה בודקים בבהיר ובכהה, במחשב ובנייד (390px).
