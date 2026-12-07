import { notFound } from "next/navigation";

// ads.txt — only published once a real AdSense publisher id is configured.
// ADSENSE_PUBLISHER_ID takes a bare "pub-XXXX" value; otherwise the id is
// derived from NEXT_PUBLIC_ADSENSE_CLIENT (the "ca-pub-XXXX" loader id).
// Without either, the route returns 404 — the correct state for a site not
// selling ads; a placeholder publisher id would be a policy violation.
export function GET() {
  const explicit = process.env.ADSENSE_PUBLISHER_ID?.trim();
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim();
  const publisher = explicit ?? (client?.startsWith("ca-pub-") ? client.slice(3) : client);
  if (!publisher) notFound();
  const body = `google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`;
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
