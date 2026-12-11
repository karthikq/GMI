"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Resource } from "i18next";
import { I18nextProvider } from "react-i18next";
import type { LanguageCode } from "@/lib/languages";
import { createClientI18n } from "./client";

export default function I18nProvider({
  language,
  resources,
  children,
}: {
  language: LanguageCode;
  resources: Resource;
  children: ReactNode;
}) {
  const [instance] = useState(() => createClientI18n(language, resources));

  useEffect(() => {
    if (instance.resolvedLanguage !== language) void instance.changeLanguage(language);
  }, [instance, language]);

  return <I18nextProvider i18n={instance}>{children}</I18nextProvider>;
}
