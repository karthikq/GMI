import { isLanguageEnabled, type LanguageCode } from "./languages";

export function localizedPath(pathname: string, language: LanguageCode): string {
  const segments = pathname.split("/").filter(Boolean);
  if (isLanguageEnabled(segments[0])) segments.shift();

  let englishPath = `/${segments.join("/")}`;
  if (segments.length === 2 && segments[0] === "india") {
    englishPath = `/article/${segments[1]}`;
  }
  if (language === "en") return englishPath;

  const localizedRoute = englishPath.startsWith("/article/")
    ? `/india/${englishPath.slice("/article/".length)}`
    : englishPath;
  return `/${language}${localizedRoute === "/" ? "" : localizedRoute}`;
}
