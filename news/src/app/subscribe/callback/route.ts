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
  const params = new URLSearchParams();
  if (subscriptionId) params.set("subscription_id", subscriptionId);
  const query = params.toString();
  return new Response(null, {
    status: 303,
    headers: { location: `/payment/status${query ? `?${query}` : ""}` },
  });
}
