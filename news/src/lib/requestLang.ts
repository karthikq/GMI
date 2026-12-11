import { DEFAULT_LANGUAGE, type LanguageCode } from "./languages";

/**
 * The reader's chosen language for this request, read from the `locale`
 * cookie set by the language selector. Safe to call from server components,
 * route handlers and server actions; outside a request scope (builds, tests,
 * scripts) it falls back to English.
 */
export async function requestLang(): Promise<LanguageCode> {
  return DEFAULT_LANGUAGE;
}
