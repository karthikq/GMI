const MAX_REPORT_BYTES = 16_384;
export const runtime = "nodejs";

export async function POST(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 204 });

  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_REPORT_BYTES) {
      await reader.cancel();
      return Response.json({ error: "Report is too large." }, { status: 413 });
    }
    chunks.push(value);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
  } catch {
    return Response.json({ error: "Invalid report." }, { status: 400 });
  }

  const reports = Array.isArray(payload) ? payload.slice(0, 20) : [payload];
  for (const item of reports) {
    if (!item || typeof item !== "object") continue;
    const report = item as Record<string, unknown>;
    const body = report.body && typeof report.body === "object"
      ? report.body as Record<string, unknown>
      : report;
    const directive = String(body.effectiveDirective ?? body.violatedDirective ?? "unknown").slice(0, 120);
    const rawBlockedUrl = String(body.blockedURL ?? body.blockedUri ?? "");
    let blockedUrl = rawBlockedUrl === "inline" || rawBlockedUrl === "eval" ? rawBlockedUrl : "unknown";
    try {
      const parsed = new URL(rawBlockedUrl);
      blockedUrl = `${parsed.origin}${parsed.pathname}`.slice(0, 300);
    } catch {
      // Do not log arbitrary report payload text or its query parameters.
    }
    console.warn("[csp-report]", { directive, blockedUrl });
  }

  return new Response(null, { status: 204 });
}
