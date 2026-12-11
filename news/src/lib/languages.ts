/**
 * Centralized language configuration for Good Morning Indian.
 * Add new languages here to enable them without code changes.
 */

export type LanguageCode =
  | "en"
  | "hi"
  | "kn"
  | "ta"
  | "te"
  | "ml"
  | "mr"
  | "bn"
  | "gu"
  | "pa"
  | "or"
  | "as";

export type LanguageConfig = {
  code: LanguageCode;
  name: string;
  nativeName: string;
  dir: "ltr" | "rtl";
  fontFamily: string;
  fontUrl?: string;
  enabled: boolean;
  regional: boolean; // Show in language selector for Indian visitors
  indicTransCode: string;
  defaultForCountry?: string; // ISO country code this language defaults to
};

/**
 * All supported languages. `enabled` controls whether the language is
 * available in the UI. `regional` controls whether it appears in the
 * language selector for Indian visitors.
 */
export const LANGUAGES: Record<LanguageCode, LanguageConfig> = {
  en: {
    code: "en",
    name: "English",
    nativeName: "English",
    dir: "ltr",
    fontFamily: "var(--font-sans)",
    enabled: true,
    regional: false,
    indicTransCode: "eng_Latn",
  },
  hi: {
    code: "hi",
    name: "Hindi",
    nativeName: "हिन्दी",
    dir: "ltr",
    fontFamily: "var(--font-hindi)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "hin_Deva",
  },
  kn: {
    code: "kn",
    name: "Kannada",
    nativeName: "ಕನ್ನಡ",
    dir: "ltr",
    fontFamily: "var(--font-kannada)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400;500;600;700&family=Noto+Serif+Kannada:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "kan_Knda",
  },
  ta: {
    code: "ta",
    name: "Tamil",
    nativeName: "தமிழ்",
    dir: "ltr",
    fontFamily: "var(--font-tamil)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&family=Noto+Serif+Tamil:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "tam_Taml",
  },
  te: {
    code: "te",
    name: "Telugu",
    nativeName: "తెలుగు",
    dir: "ltr",
    fontFamily: "var(--font-telugu)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Telugu:wght@400;500;600;700&family=Noto+Serif+Telugu:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "tel_Telu",
  },
  ml: {
    code: "ml",
    name: "Malayalam",
    nativeName: "മലയാളം",
    dir: "ltr",
    fontFamily: "var(--font-malayalam)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;600;700&family=Noto+Serif+Malayalam:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "mal_Mlym",
  },
  mr: {
    code: "mr",
    name: "Marathi",
    nativeName: "मराठी",
    dir: "ltr",
    fontFamily: "var(--font-marathi)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "mar_Deva",
  },
  bn: {
    code: "bn",
    name: "Bengali",
    nativeName: "বাংলা",
    dir: "ltr",
    fontFamily: "var(--font-bengali)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&family=Noto+Serif+Bengali:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "ben_Beng",
  },
  gu: {
    code: "gu",
    name: "Gujarati",
    nativeName: "ગુજરાતી",
    dir: "ltr",
    fontFamily: "var(--font-gujarati)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;500;600;700&family=Noto+Serif+Gujarati:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "guj_Gujr",
  },
  pa: {
    code: "pa",
    name: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    dir: "ltr",
    fontFamily: "var(--font-punjabi)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Gurmukhi:wght@400;500;600;700&family=Noto+Serif+Gurmukhi:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "pan_Guru",
  },
  or: {
    code: "or",
    name: "Odia",
    nativeName: "ଓଡ଼ିଆ",
    dir: "ltr",
    fontFamily: "var(--font-odia)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Oriya:wght@400;500;600;700&family=Noto+Serif+Oriya:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "ory_Orya",
  },
  as: {
    code: "as",
    name: "Assamese",
    nativeName: "অসমীয়া",
    dir: "ltr",
    fontFamily: "var(--font-assamese)",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&family=Noto+Serif+Bengali:wght@400;500;600;700&display=swap",
    enabled: true,
    regional: true,
    indicTransCode: "asm_Beng",
  },
};

/** Languages currently enabled for production use */
export const ENABLED_LANGUAGES = Object.values(LANGUAGES).filter((l) => l.enabled);

/** Regional languages shown to Indian visitors */
export const REGIONAL_LANGUAGES = Object.values(LANGUAGES).filter((l) => l.regional && l.enabled);

/** Get language config by code */
export function getLanguage(code: string): LanguageConfig | undefined {
  return LANGUAGES[code as LanguageCode];
}

/** Check if a language code is enabled */
export function isLanguageEnabled(code: string | undefined): code is LanguageCode {
  const lang = code ? getLanguage(code) : undefined;
  return lang?.enabled ?? false;
}

/** Get the default language */
export const DEFAULT_LANGUAGE: LanguageCode = "en";

/** Indian state to language mapping for regional suggestions */
export const STATE_TO_LANGUAGE: Record<string, LanguageCode[]> = {
  // Hindi belt
  "Delhi": ["hi"],
  "Haryana": ["hi"],
  "Himachal Pradesh": ["hi"],
  "Jammu and Kashmir": ["hi"],
  "Punjab": ["pa"],
  "Rajasthan": ["hi"],
  "Uttar Pradesh": ["hi"],
  "Uttarakhand": ["hi"],
  "Chhattisgarh": ["hi"],
  "Madhya Pradesh": ["hi"],
  "Bihar": ["hi"],
  // South
  "Andhra Pradesh": ["te"],
  "Karnataka": ["kn"],
  "Kerala": ["ml"],
  "Tamil Nadu": ["ta"],
  "Telangana": ["te"],
  // East
  "Assam": ["as"],
  "West Bengal": ["bn"],
  "Odisha": ["or"],
  // West
  "Goa": ["hi", "kn"],
  "Gujarat": ["gu"],
  "Maharashtra": ["mr"],
};

/** Country to default language mapping */
export const COUNTRY_TO_LANGUAGE: Record<string, LanguageCode> = {
  "IN": "en", // Default to English for India, let user choose regional
  // Future: add other countries as needed
};
