import { NextResponse } from "next/server";
import { submitContactMessageData } from "@/lib/contactSubmission";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Submit a valid contact form." },
      { status: 400 },
    );
  }

  const ip =
    request.headers
      .get("x-forwarded-for")
      ?.split(",")[0]
      .trim()
      .slice(0, 64) || "unknown";
  const result = await submitContactMessageData(formData, ip);
  const { httpStatus, ...body } = result;
  return NextResponse.json(body, { status: httpStatus });
}
