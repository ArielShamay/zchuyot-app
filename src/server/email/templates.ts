import { APP_NAME } from "@/config/app";

/** Hebrew email copy: calm, short, second person. */
export function otpMail(otp: string, type: "sign-in" | "email-verification" | "forget-password" | "change-email") {
  const subjects = {
    "sign-in": `קוד הכניסה שלך ל״${APP_NAME}״`,
    "email-verification": `אימות כתובת המייל שלך ב״${APP_NAME}״`,
    "forget-password": `קוד לאיפוס הסיסמה ב״${APP_NAME}״`,
    "change-email": `קוד לאישור החלפת המייל ב״${APP_NAME}״`,
  } as const;
  return {
    subject: subjects[type],
    text: `הקוד שלך: ${otp}\n\nהקוד תקף ל-10 דקות. אם לא ביקשת אותו, אפשר להתעלם מהמייל.`,
  };
}

export function resetPasswordMail(url: string) {
  return {
    subject: `איפוס סיסמה ב״${APP_NAME}״`,
    text: `ביקשת לאפס את הסיסמה.\nלחיצה על הקישור תוביל אותך לבחירת סיסמה חדשה:\n${url}\n\nאם לא ביקשת, אפשר להתעלם מהמייל.`,
  };
}

export function verifyEmailMail(url: string) {
  return {
    subject: `אימות כתובת המייל ב״${APP_NAME}״`,
    text: `כדי לאמת את כתובת המייל שלך, לחצו על הקישור:\n${url}`,
  };
}
