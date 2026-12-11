/**
 * i18n helper functions for translations
 */

import { en } from "./messages/en";
import { hi } from "./messages/hi";
import { kn } from "./messages/kn";
import { DEFAULT_LANGUAGE, isLanguageEnabled } from "../lib/languages";
import type { Translations } from "./messages/en";

export type { Translations } from "./messages/en";

/** All available translations */
export const translations: Record<string, Translations> = {
  en,
  hi,
  kn,
};

/**
 * Get translations for a language code.
 * Falls back to English if the language is not available.
 */
export function getTranslations(lang: string): Translations {
  if (isLanguageEnabled(lang) && translations[lang]) {
    return translations[lang];
  }
  return translations[DEFAULT_LANGUAGE];
}

/**
 * Get a nested translation value by dot notation.
 * Example: getTranslation(t, "nav.todayEdition")
 */
export function getTranslation(
  t: Translations,
  path: string,
): string {
  const keys = path.split(".");
  let value: unknown = t;

  for (const key of keys) {
    if (value && typeof value === "object" && key in value) {
      value = (value as Record<string, unknown>)[key];
    } else {
      return path; // Return the path if key not found
    }
  }

  return typeof value === "string" ? value : path;
}

/**
 * Format a date according to the locale.
 */
export function formatDate(
  date: Date | string,
  locale: string = "en",
  options?: Intl.DateTimeFormatOptions,
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const localeMap: Record<string, string> = {
    en: "en-US",
    hi: "hi-IN",
    kn: "kn-IN",
  };
  return d.toLocaleDateString(localeMap[locale] || "en-US", options);
}

/**
 * Format a time according to the locale.
 */
export function formatTime(
  date: Date | string,
  locale: string = "en",
  options?: Intl.DateTimeFormatOptions,
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const localeMap: Record<string, string> = {
    en: "en-US",
    hi: "hi-IN",
    kn: "kn-IN",
  };
  return d.toLocaleTimeString(localeMap[locale] || "en-US", options);
}

/**
 * Format a number according to the locale.
 */
export function formatNumber(
  num: number,
  locale: string = "en",
  options?: Intl.NumberFormatOptions,
): string {
  const localeMap: Record<string, string> = {
    en: "en-US",
    hi: "hi-IN",
    kn: "kn-IN",
  };
  return new Intl.NumberFormat(localeMap[locale] || "en-US", options).format(num);
}

/**
 * Format relative time (e.g., "2 hours ago") according to the locale.
 */
export function formatRelativeTime(
  date: Date | string,
  locale: string = "en",
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  const t = getTranslations(locale);

  if (diffSec < 60) return t.common.justNow;
  if (diffMin < 60) return `${diffMin} ${t.common.minutes.split(" ")[0]} ${t.common.ago}`;
  if (diffHour < 24) return `${diffHour} ${t.common.hours.split(" ")[0]} ${t.common.ago}`;
  if (diffDay < 7) return `${diffDay} ${t.common.days.split(" ")[0]} ${t.common.ago}`;

  return formatDate(d, locale, { month: "short", day: "numeric" });
}
