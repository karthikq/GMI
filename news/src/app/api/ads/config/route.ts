import { getAdsConfig, publicAdsConfig } from "@/lib/ads";

export async function GET() {
  return Response.json(publicAdsConfig(await getAdsConfig()), {
    headers: { "Cache-Control": "no-store" },
  });
}
