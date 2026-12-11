import { DEFAULT_LANGUAGE, type LanguageCode } from "./languages";

export type RegionInfo = {
  country?: string;
  state?: string;
  isIndian: boolean;
  detectedLanguage: LanguageCode;
  suggestedLanguages: LanguageCode[];
};

export async function getRegionInfo(): Promise<RegionInfo> {
  return {
    isIndian: false,
    detectedLanguage: DEFAULT_LANGUAGE,
    suggestedLanguages: [],
  };
}

export async function shouldShowLanguageSelector(): Promise<boolean> {
  return false;
}

export async function getRequestLanguage(
  _urlLanguage?: string,
  _userPreference?: string,
  _cookieLanguage?: string,
): Promise<LanguageCode> {
  return DEFAULT_LANGUAGE;
}
