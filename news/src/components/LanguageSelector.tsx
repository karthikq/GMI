"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "next/navigation";
import { localizedPath } from "@/lib/localeRouting";
import {
  ENABLED_LANGUAGES,
  getLanguage,
  isLanguageEnabled,
  type LanguageCode,
} from "@/lib/languages";

export default function LanguageSelector() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [pendingLanguage, setPendingLanguage] = useState<LanguageCode | null>(null);
  const [showRecommendation, setShowRecommendation] = useState(false);
  const [recommended, setRecommended] = useState<LanguageCode | null>(null);
  const [saveError, setSaveError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { t, i18n } = useTranslation("common");
  const detectedLocale = i18n.resolvedLanguage ?? i18n.language;
  const currentLang = isLanguageEnabled(detectedLocale)
    ? detectedLocale as LanguageCode
    : "en";
  const current = getLanguage(currentLang);
  const selectedLanguage = pendingLanguage ?? currentLang;
  const visibleLanguages = ENABLED_LANGUAGES.filter((language) =>
    `${language.nativeName} ${language.name} ${language.code}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  useEffect(() => {
    fetch("/api/preferences/language")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        const recommendation = payload?.recommendation;
        if (
          !payload?.preferences?.languagePromptDismissed &&
          typeof recommendation === "string" &&
          recommendation !== currentLang &&
          isLanguageEnabled(recommendation)
        ) {
          setRecommended(recommendation as LanguageCode);
          setShowRecommendation(true);
        }
      })
      .catch((error: unknown) => console.error("[i18n] failed to load language recommendation", error));
  }, [currentLang]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const savePreference = async (language: LanguageCode, dismissed = false) => {
    const response = await fetch("/api/preferences/language", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ language, languagePromptDismissed: dismissed }),
    });
    if (!response.ok) throw new Error("Unable to save the language preference.");
  };

  const pushLanguagePath = (language: LanguageCode) => {
    router.push(localizedPath(window.location.pathname, language));
  };

  const navigateToLanguage = async (language: LanguageCode) => {
    setSaveError(false);
    await savePreference(language);
    await i18n.changeLanguage(language);
    setOpen(false);
    pushLanguagePath(language);
  };

  const dismissRecommendation = async (language: LanguageCode) => {
    setShowRecommendation(false);
    try {
      await savePreference(language, true);
      if (language !== currentLang) {
        await i18n.changeLanguage(language);
        pushLanguagePath(language);
      }
    } catch (error) {
      setSaveError(true);
      setShowRecommendation(true);
      console.error("[i18n] failed to persist language preference", error);
    }
  };

  return (
    <div className="language-selector" ref={ref}>
      <button
        type="button"
        className="language-selector-trigger"
        onClick={() => {
          setPendingLanguage(currentLang);
          setOpen(!open);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t("language.select")}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="language-icon">
          <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
          <path
            d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
        <span className="language-name">{current?.nativeName || current?.name}</span>
        <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" className={`chevron ${open ? "open" : ""}`}>
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <>
          <button className="language-backdrop" type="button" aria-label={t("common.close")} onClick={() => setOpen(false)} />
          <div className="language-dropdown" role="dialog" aria-modal="true" aria-label={t("language.select")}>
            <input
              className="language-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("language.searchLanguages")}
              aria-label={t("language.searchLanguages")}
            />
            <div className="language-options" role="listbox" aria-label={t("language.select")}>
              {visibleLanguages.map((language) => (
                <button
                  key={language.code}
                  type="button"
                  className={`language-option ${language.code === selectedLanguage ? "active" : ""}`}
                  onClick={() => setPendingLanguage(language.code)}
                  role="option"
                  aria-selected={language.code === selectedLanguage}
                >
                  <span>
                    <span className="language-native">{language.nativeName}</span>
                    <span className="language-english">{language.name}</span>
                  </span>
                  {language.code === selectedLanguage && <span aria-label={t("language.current")}>✓</span>}
                </button>
              ))}
            </div>
            {saveError && <p className="language-save-error" role="alert">{t("language.saveError")}</p>}
            <div className="language-selector-actions">
              <button type="button" className="button outline" onClick={() => setOpen(false)}>
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="button"
                disabled={selectedLanguage === currentLang}
                onClick={() => void navigateToLanguage(selectedLanguage).catch((error: unknown) => {
                  setSaveError(true);
                  console.error("[i18n] failed to persist language preference", error);
                })}
              >
                {t("language.apply")}
              </button>
            </div>
          </div>
        </>
      )}

      {showRecommendation && recommended && (
        <div className="language-recommendation" role="dialog" aria-modal="false">
          <p>{t("language.preferReading", { language: getLanguage(recommended)?.nativeName ?? recommended })}</p>
          {saveError && <p className="language-save-error" role="alert">{t("language.saveError")}</p>}
          <div>
            <button type="button" className="button outline" onClick={() => void dismissRecommendation("en")}>
              {t("language.continueEnglish")}
            </button>
            <button type="button" className="button" onClick={() => void dismissRecommendation(recommended)}>
              {t("language.switchTo", { language: getLanguage(recommended)?.nativeName ?? recommended })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
