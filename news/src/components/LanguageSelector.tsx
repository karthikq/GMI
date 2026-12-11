"use client";

import { useState, useRef, useEffect } from "react";
import { ENABLED_LANGUAGES, getLanguage, type LanguageCode } from "@/lib/languages";
import { useLanguage } from "./LanguageProvider";

export default function LanguageSelector() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { lang: currentLang, t, setLang } = useLanguage();

  const current = getLanguage(currentLang);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleLanguageChange = (lang: LanguageCode) => {
    setLang(lang);
    setOpen(false);
  };

  return (
    <div className="language-selector" ref={ref}>
      <button
        type="button"
        className="language-selector-trigger"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={t.language.select}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          aria-hidden="true"
          className="language-icon"
        >
          <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
          <path
            d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
        <span className="language-name">{current?.nativeName || current?.name}</span>
        <svg
          viewBox="0 0 24 24"
          width="12"
          height="12"
          aria-hidden="true"
          className={`chevron ${open ? "open" : ""}`}
        >
          <path
            d="M6 9l6 6 6-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div className="language-dropdown" role="listbox" aria-label={t.language.select}>
          {ENABLED_LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              className={`language-option ${lang.code === currentLang ? "active" : ""}`}
              onClick={() => handleLanguageChange(lang.code)}
              role="option"
              aria-selected={lang.code === currentLang}
            >
              <span className="language-native">{lang.nativeName}</span>
              <span className="language-english">{lang.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
