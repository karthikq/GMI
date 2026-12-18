import { confirmEmailWithToken } from "@/lib/authTokens";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: unknown };
    const token = String(body.token ?? "");
    if (!token || !(await confirmEmailWithToken(token))) {
      return Response.json({ ok: false, error: "This verification link is invalid or has expired." }, { status: 400 });
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false, error: "This verification link is invalid or has expired." }, { status: 400 });
  }
}
