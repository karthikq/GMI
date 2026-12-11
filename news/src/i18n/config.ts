import { DEFAULT_LANGUAGE, LANGUAGES, type LanguageCode } from "@/lib/languages";

export const fallbackLng = DEFAULT_LANGUAGE;
export const supportedLngs = Object.keys(LANGUAGES) as LanguageCode[];
export const defaultNS = "common";

export const namespaces = [
  "common",
  "navigation",
  "home",
  "article",
  "search",
  "auth",
  "profile",
  "subscription",
  "newsletter",
  "notifications",
  "markets",
  "errors",
  "settings",
  "admin",
] as const;

export const clientNamespaces = [
  "common",
  "navigation",
  "article",
  "search",
  "auth",
  "notifications",
] as const;

export type Namespace = (typeof namespaces)[number];
export type TranslationResource = Record<string, unknown>;

export async function loadNamespace(
  language: LanguageCode,
  namespace: Namespace,
): Promise<TranslationResource> {
  const resourceModule = await import(`./locales/${language}/${namespace}.json`);
  return resourceModule.default as TranslationResource;
}
