"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { getTranslations } from "@/i18n";
import type { Translations } from "@/i18n/messages/en";
import { DEFAULT_LANGUAGE, type LanguageCode } from "@/lib/languages";

type LanguageContextType = {
  lang: LanguageCode;
  t: Translations;
  setLang: (lang: LanguageCode) => void;
};

const LanguageContext = createContext<LanguageContextType | null>(null);

export function LanguageProvider({
  children,
  initialLang = DEFAULT_LANGUAGE,
}: {
  children: ReactNode;
  initialLang?: LanguageCode;
}) {
  const [lang, setLangState] = useState<LanguageCode>(initialLang);
  const t: Translations = getTranslations(lang);

  // Keep the document language in sync with the English default or an explicit change.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.lang = lang;
  }, [lang]);

  const setLang = (newLang: LanguageCode) => {
    setLangState(newLang);
    // Set cookie
    document.cookie = `locale=${newLang}; path=/; max-age=31536000; SameSite=Lax`;
  };

  return (
    <LanguageContext.Provider value={{ lang, t, setLang }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return context;
}
