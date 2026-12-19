import { getSessionUser } from "@/lib/auth";
import { connect } from "@/lib/db";
import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import {
  createInvitation,
  InvitationError,
  invitationRateLimitHit,
  listAdminInvitations,
  type InvitationActor,
} from "@/lib/invites";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return privateJson({ error: "Only administrators can manage newsroom invitations." }, { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const dateValue = (value: string | null, end = false) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const date = new Date(`${value}T${end ? "23:59:59.999" : "00:00:00.000"}Z`);
    return Number.isNaN(date.getTime()) ? undefined : date;
  };
  try {
    await connect();
    const data = await listAdminInvitations({
      search: params.get("search") ?? undefined,
      role: params.get("role") ?? undefined,
      status: params.get("status") ?? undefined,
      from: dateValue(params.get("from")),
      to: dateValue(params.get("to"), true),
      page: Number(params.get("page") ?? 1),
      pageSize: 20,
    });
    return privateJson(data);
  } catch {
    return privateJson({ error: "Couldn't load invitations. Try again." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginJsonPost(request)) {
    return privateJson({ error: "Request rejected." }, { status: 403 });
  }
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return privateJson({ error: "Only administrators can send newsroom invitations." }, { status: 403 });
  }
  const throttle = await invitationRateLimitHit(`create:${user.id}`, 20, 60 * 60_000);
  if (!throttle.allowed) {
    return privateJson(
      { error: "Too many invitations were sent. Try again later." },
      { status: 429, headers: { "Retry-After": String(throttle.retryAfterSec ?? 3600) } },
    );
  }
  const body = await readSmallJson(request);
  if (!body) return privateJson({ error: "Invalid request." }, { status: 400 });
  const email = typeof body.email === "string" ? body.email : "";
  const role = typeof body.role === "string" ? body.role : "";
  const personalMessage =
    typeof body.personalMessage === "string" ? body.personalMessage.slice(0, 1000) : "";
  try {
    const result = await createInvitation({
      email,
      role,
      personalMessage,
      actor: {
        id: user.id,
        email: user.email ?? "",
        name: user.name || user.email || "Administrator",
      } satisfies InvitationActor,
    });
    if (result.delivery !== "sent") {
      return privateJson(
        {
          ok: false,
          saved: true,
          invitationId: result.id,
          error: "The invitation is saved, but the email provider did not accept the message. Retry it from invitation management.",
        },
        { status: 502 },
      );
    }
    return privateJson({ ok: true, invitationId: result.id }, { status: 201 });
  } catch (error) {
    if (error instanceof InvitationError) {
      const status = error.code === "duplicate" ? 409 : error.code === "invalid" || error.code === "role-invalid" ? 400 : 403;
      return privateJson({ error: error.message }, { status });
    }
    return privateJson({ error: "Couldn't save the invitation. Try again." }, { status: 503 });
  }
}
