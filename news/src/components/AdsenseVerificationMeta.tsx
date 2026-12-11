import { connection } from "next/server";
import { getAdsConfig } from "@/lib/ads";

export default async function AdsenseVerificationMeta() {
  await connection();
  let config;
  try {
    config = await getAdsConfig();
  } catch (error) {
    console.error(
      "[ads] Could not load the verification publisher ID:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
  if (!config.clientId) return null;
  return <meta name="google-adsense-account" content={config.clientId} />;
}
