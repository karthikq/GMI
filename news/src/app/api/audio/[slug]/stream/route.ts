import { err } from "@/lib/notifications/http";
import { audioBytesFor, verifyStreamToken } from "@/lib/audio/service";

// GET /api/audio/[slug]/stream?e=<exp>&t=<token> — signed-bytes endpoint.
// The manifest route issues the token after the entitlement check, so this
// route only validates signature + expiry; storage URLs never leave the
// server.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const url = new URL(request.url);
  const expiresAt = Number(url.searchParams.get("e"));
  const token = String(url.searchParams.get("t") ?? "");
  if (!verifyStreamToken(slug, expiresAt, token)) return err("This audio link has expired.", 403);

  const result = await audioBytesFor(slug);
  if ("error" in result) return err(result.error, 404);

  const size = result.bytes.length;
  const headers: Record<string, string> = {
    "Content-Type": result.contentType,
    "Accept-Ranges": "bytes",
    // Signed and short-lived — private caches only, nothing shared.
    "Cache-Control": "private, max-age=600",
  };

  // Range support so the seek bar can jump into unbuffered audio.
  const range = request.headers.get("range");
  const match = range ? /^bytes=(\d+)-(\d*)$/.exec(range) : null;
  if (match) {
    const start = Math.min(Number(match[1]), size - 1);
    const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    return new Response(new Uint8Array(result.bytes.subarray(start, end + 1)), {
      status: 206,
      headers: {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(end - start + 1),
      },
    });
  }

  return new Response(new Uint8Array(result.bytes), {
    headers: { ...headers, "Content-Length": String(size) },
  });
}
