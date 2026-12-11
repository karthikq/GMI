import "server-only";
import { createInstance, type Resource } from "i18next";
import { DEFAULT_LANGUAGE, isLanguageEnabled, type LanguageCode } from "@/lib/languages";
import { defaultNS, loadNamespace, namespaces, type Namespace } from "./config";
import { requestLang } from "@/lib/requestLang";

export async function getI18nResources(
  language: LanguageCode,
  requiredNamespaces: readonly Namespace[] = namespaces,
): Promise<Resource> {
  const languages = language === DEFAULT_LANGUAGE ? [DEFAULT_LANGUAGE] : [language, DEFAULT_LANGUAGE];
  const resourceEntries = await Promise.all(
    languages.map(async (lng) => {
      const entries = await Promise.all(
        requiredNamespaces.map(async (ns) => [ns, await loadNamespace(lng, ns)] as const),
      );
      return [lng, Object.fromEntries(entries)] as const;
    }),
  );
  return Object.fromEntries(resourceEntries) as Resource;
}

export async function getServerI18n(
  requiredNamespaces: readonly Namespace[] = namespaces,
  requestedLanguage?: string,
) {
  const language = requestedLanguage && isLanguageEnabled(requestedLanguage)
    ? requestedLanguage as LanguageCode
    : await requestLang();
  const resources = await getI18nResources(language, requiredNamespaces);
  const instance = createInstance();
  await instance.init({
    lng: language,
    fallbackLng: DEFAULT_LANGUAGE,
    resources,
    ns: [...requiredNamespaces],
    defaultNS,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return { language, i18n: instance };
}
