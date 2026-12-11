/**
 * Server-side region detection based on IP address.
 * Uses IP headers from the request and caches results.
 * NOTE: This file should only be imported in Server Components.
 */

import { headers } from "next/headers";
import { DEFAULT_LANGUAGE, getLanguage, STATE_TO_LANGUAGE, type LanguageCode } from "./languages";

export type RegionInfo = {
  country?: string; // ISO 3166-1 alpha-2
  state?: string; // State/region name
  city?: string;
  isIndian: boolean;
  detectedLanguage: LanguageCode;
  suggestedLanguages: LanguageCode[];
};

/**
 * Extract client IP from request headers.
 * Checks common proxy headers in order of trust.
 */
function getClientIP(headersList: Headers): string | null {
  // Vercel/Cloudflare
  const cfIp = headersList.get("cf-connecting-ip");
  if (cfIp) return cfIp;

  // Standard proxy headers
  const forwarded = headersList.get("x-forwarded-for");
  if (forwarded) {
    // Take the first IP (client IP) from the list
    return forwarded.split(",")[0].trim();
  }

  const realIp = headersList.get("x-real-ip");
  if (realIp) return realIp;

  // Fallback
  return headersList.get("x-client-ip");
}

/**
 * Look up country/state from IP using a free geolocation API.
 * Caches results in memory for performance.
 */
const geoCache = new Map<string, { country?: string; state?: string; city?: string; expires: number }>();
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

async function lookupGeo(ip: string): Promise<{ country?: string; state?: string; city?: string } | null> {
  // Check cache first
  const cached = geoCache.get(ip);
  if (cached && cached.expires > Date.now()) {
    return { country: cached.country, state: cached.state, city: cached.city };
  }

  try {
    // Use ipapi.co for free geolocation (1000 requests/day free tier)
    // For production, consider a paid service or self-hosted MaxMind database
    const response = await fetch(`https://ipapi.co/${ip}/json/`, {
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      console.error(`[geo] ipapi.co returned ${response.status}`);
      return null;
    }

    const data = await response.json();
    if (data.error) {
      console.error(`[geo] ipapi.co error: ${data.reason}`);
      return null;
    }

    const result = {
      country: data.country_code,
      state: data.region,
      city: data.city,
    };

    // Cache the result
    geoCache.set(ip, { ...result, expires: Date.now() + CACHE_TTL });

    return result;
  } catch (error) {
    console.error(`[geo] Failed to lookup IP ${ip}:`, error);
    return null;
  }
}

/**
 * Get region information for the current request.
 * This is a server-side function that reads headers.
 */
export async function getRegionInfo(): Promise<RegionInfo> {
  const headersList = await headers();
  const ip = getClientIP(headersList);

  // Default to English if no IP or lookup fails
  if (!ip) {
    return {
      isIndian: false,
      detectedLanguage: DEFAULT_LANGUAGE,
      suggestedLanguages: [DEFAULT_LANGUAGE],
    };
  }

  const geo = await lookupGeo(ip);
  if (!geo?.country) {
    return {
      isIndian: false,
      detectedLanguage: DEFAULT_LANGUAGE,
      suggestedLanguages: [DEFAULT_LANGUAGE],
    };
  }

  const isIndian = geo.country === "IN";
  const suggestedLanguages: LanguageCode[] = [];

  // If Indian visitor, suggest regional languages based on state
  if (isIndian && geo.state) {
    const stateLangs = STATE_TO_LANGUAGE[geo.state] ?? [];
    for (const lang of stateLangs) {
      if (getLanguage(lang)?.enabled && !suggestedLanguages.includes(lang)) {
        suggestedLanguages.push(lang);
      }
    }
  }

  // Default to English for international visitors
  // For Indian visitors, still default to English but show selector
  const detectedLanguage = DEFAULT_LANGUAGE;

  return {
    country: geo.country,
    state: geo.state,
    city: geo.city,
    isIndian,
    detectedLanguage,
    suggestedLanguages,
  };
}

/**
 * Determine if the language selector should be shown.
 * Only show for Indian visitors.
 */
export async function shouldShowLanguageSelector(): Promise<boolean> {
  const region = await getRegionInfo();
  return region.isIndian;
}

/**
 * Get the appropriate language for a request.
 * Priority: explicit URL > user preference > cookie > region detection > English
 * NOTE: This function should only be used in Server Components.
 */
export async function getRequestLanguage(
  urlLanguage?: string,
  userPreference?: string,
  cookieLanguage?: string,
): Promise<LanguageCode> {
  // 1. Explicit URL parameter (highest priority)
  if (urlLanguage && getLanguage(urlLanguage)?.enabled) {
    return urlLanguage as LanguageCode;
  }

  // 2. User preference (for authenticated users)
  if (userPreference && getLanguage(userPreference)?.enabled) {
    return userPreference as LanguageCode;
  }

  // 3. Cookie preference (for guests)
  if (cookieLanguage && getLanguage(cookieLanguage)?.enabled) {
    return cookieLanguage as LanguageCode;
  }

  // 4. Default to English
  return DEFAULT_LANGUAGE;
}
