import { awaitReconcile } from "@/lib/cashfree";

const PARAMS = [
  "sub",
  "subscription_id",
  "cf_subscriptionId",
  "cf_subscription_id",
  "cf_subReferenceId",
  "sid",
];

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}

async function handle(request: Request) {
  const url = new URL(request.url);
  let subscriptionId =
    PARAMS.map((parameter) => url.searchParams.get(parameter)).find(Boolean) ?? null;
  if (!subscriptionId && request.method === "POST") {
    try {
      const form = await request.formData();
      subscriptionId =
        PARAMS.map((parameter) => String(form.get(parameter) ?? "")).find(Boolean) ?? null;
    } catch {
      subscriptionId = null;
    }
  }
  const status = subscriptionId ? await awaitReconcile(subscriptionId) : "failed";
  const target = `/subscribe?status=${status}`;
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target}"><title>Returning to Good Morning Indian…</title></head><body><script>location.replace(${JSON.stringify(target)})</script><p>Confirming your subscription… <a href="${target}">Continue</a></p></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}
