import { notFound } from "next/navigation";
import { getAdsConfig } from "@/lib/ads";

export async function GET() {
  const { clientId } = await getAdsConfig();
  if (!/^ca-pub-\d{16}$/.test(clientId)) notFound();
  const publisher = clientId.slice(3);
  const body = `google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
