import { handlePayuCallback } from "@/lib/payu";

export async function POST(request: Request) {
  return handlePayuCallback(request);
}
