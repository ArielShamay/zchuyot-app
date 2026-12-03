/**
 * The app's display name and tagline, in one place.
 * Renaming the app is a one-line change here. Not covered: the SMTP_FROM default in src/env.ts
 * (an env value; set SMTP_FROM in the environment) and the "rights" feature label in src/config/nav.ts,
 * which is the feature name, not the app name.
 * No imports here: this file is also bundled into the service worker (src/sw.ts, scripts/build-sw.mjs).
 */
export const APP_NAME = "פסטרמה";

/** The slogan under the name (login screens). */
export const APP_TAGLINE = "מסדרים את הבלאגן";

export const APP_DESCRIPTION = "מסדרים את הבלאגן: מעקב אחר החזרים, משימות, תשלומים וזכויות לנכי צה״ל ולמלווים שלהם.";
