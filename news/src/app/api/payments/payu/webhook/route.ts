import { handlePayuWebhook } from "@/lib/payu";

export async function POST(request: Request) {
  return handlePayuWebhook(request);
}
