/** Plain Hebrew labels for the notification kinds the rules engine produces (muting is per kind). */
export const NOTIFICATION_KIND_LABELS: { kind: string; label: string; hint: string }[] = [
  { kind: "monthly_submission", label: "יום ההגשה החודשי", hint: "תזכורת להגיש את הקבלות של החודש" },
  { kind: "missing_recurring_receipt", label: "קבלה שחסרה", hint: "טיפול קבוע שעדיין לא הוזנה לו קבלה החודש" },
  { kind: "claim_unpaid_45d", label: "בקשה שעוד לא שולמה", hint: "עברו 45 יום מההגשה בלי תשלום" },
  { kind: "claim_balance_30d", label: "יתרה בבקשה ששולמה חלקית", hint: "כדאי לברר מה עם היתרה" },
  { kind: "completion_untouched", label: "השלמה שביקש האגף", hint: "בקשה שמחכה להשלמה ממך" },
  { kind: "approval_expiring", label: "אישור שעומד לפוג", hint: "אישור טיפולים שתוקפו מסתיים בקרוב" },
  { kind: "quota_low", label: "מכסת טיפולים מתמעטת", hint: "נשארו מעט טיפולים באישור" },
  { kind: "cap_80", label: "תקרה שנתית מתקרבת", hint: "ניצלת כ־80% מתקרה" },
  { kind: "wallet_unused", label: "ארנק שנתי שלא נוצל", hint: "תזכורת לנצל לפני סוף השנה" },
  { kind: "grant_missing", label: "מענק שלא נכנס", hint: "מענק שהיה אמור להגיע" },
  { kind: "event_deadline", label: "מועד אחרון לאירוע", hint: "למשל מענק אירוע שיש לו תאריך אחרון" },
  { kind: "entitlement_deadline", label: "מועד אחרון לזכות", hint: "זכות שכדאי לממש עד תאריך מסוים" },
  { kind: "rate_update", label: "עדכון תעריפים", hint: "תעריף רשמי השתנה" },
  { kind: "task_due", label: "משימה שהגיע מועדה", hint: "תזכורת ביום שקבעת למשימה" },
];
