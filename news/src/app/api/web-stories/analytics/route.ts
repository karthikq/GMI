import { recordStoryEvent } from "@/lib/webStories";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug") || "";
  const event = url.searchParams.get("event") || "";
  const slide = url.searchParams.get("slide") || undefined;
  const source = url.searchParams.get("source") || undefined;
  if (/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug)) {
    await recordStoryEvent(slug, event, slide, source);
  }
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Cache-Control": "no-store",
    },
  });
}
