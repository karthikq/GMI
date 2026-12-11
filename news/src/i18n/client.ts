"use client";

import { createInstance, type Resource } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import resourcesToBackend from "i18next-resources-to-backend";
import { initReactI18next } from "react-i18next";
import { DEFAULT_LANGUAGE, type LanguageCode } from "@/lib/languages";
import { defaultNS, loadNamespace, namespaces, supportedLngs, type Namespace } from "./config";

export function createClientI18n(language: LanguageCode, resources: Resource) {
  const instance = createInstance();
  void instance
    .use(LanguageDetector)
    .use(resourcesToBackend(async (lng: string, ns: string) => {
      if (!namespaces.includes(ns as Namespace)) {
        throw new Error(`Unsupported i18n namespace: ${ns}`);
      }
      const normalizedLanguage = lng.split("-")[0] as LanguageCode;
      return loadNamespace(normalizedLanguage, ns as Namespace);
    }))
    .use(initReactI18next)
    .init({
      lng: language,
      fallbackLng: DEFAULT_LANGUAGE,
      supportedLngs,
      resources,
      ns: Object.keys(resources[language] ?? {}),
      defaultNS,
      interpolation: { escapeValue: false },
      detection: {
        order: ["cookie", "navigator"],
        lookupCookie: "locale",
        caches: [],
        convertDetectedLanguage: (detected) => detected.split("-")[0],
      },
      react: { useSuspense: false },
      returnNull: false,
    });
  return instance;
}
