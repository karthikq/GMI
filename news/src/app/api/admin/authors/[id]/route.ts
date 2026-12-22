import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { requireAdmin, isResponse } from "@/lib/notifications/http";
import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import { isKnownRole } from "@/lib/invitationPolicy";
import { AUTHOR_BEATS, DEFAULT_BEAT_CONFIG, cleanStringList, isAuthorBeat, normalizeBeatConfig } from "@/lib/authorBeats";
import { recordAdminAction } from "@/lib/adminAudit";

const SUPPORTED_ROLES = ["admin", "editor", "editorial", "journalist", "subscriber", "reader"];

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginJsonPost(request)) return privateJson({ error: "Request rejected." }, { status: 403 });
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  if (!ObjectId.isValid(id)) return privateJson({ error: "Author not found." }, { status: 404 });
  const body = await readSmallJson(request);
  if (!body) return privateJson({ error: "Invalid request." }, { status: 400 });

  const userId = new ObjectId(id);
  try {
    await connect();
    const existing = await collections.users.findOne(
      { _id: userId },
      { projection: { role: 1, beat: 1, secondaryBeats: 1, beatConfig: 1 } },
    );
    if (!existing) return privateJson({ error: "Author not found." }, { status: 404 });
    const set: Record<string, unknown> = {};
    const changed: string[] = [];

    if (Object.hasOwn(body, "role")) {
      if (typeof body.role !== "string" || !SUPPORTED_ROLES.includes(body.role) || !isKnownRole(body.role)) {
        return privateJson({ error: "Choose a valid role." }, { status: 400 });
      }
      set.role = body.role;
      if (body.role !== existing.role) changed.push("role");
    }
    if (Object.hasOwn(body, "beat")) {
      if (!isAuthorBeat(body.beat)) return privateJson({ error: "Choose a valid beat." }, { status: 400 });
      set.beat = body.beat;
      if (body.beat !== existing.beat) changed.push("beat");
    }
    if (Object.hasOwn(body, "secondaryBeats")) {
      if (!Array.isArray(body.secondaryBeats) || body.secondaryBeats.some((beat) => typeof beat !== "string")) {
        return privateJson({ error: "secondaryBeats must be an array of strings." }, { status: 400 });
      }
      const beats = cleanStringList(body.secondaryBeats, AUTHOR_BEATS.length, 40);
      if (!beats || beats.some((beat) => !isAuthorBeat(beat))) {
        return privateJson({ error: "Choose valid secondary beats." }, { status: 400 });
      }
      set.secondaryBeats = beats;
      changed.push("secondaryBeats");
    }
    if (Object.hasOwn(body, "beatConfig")) {
      if (!body.beatConfig || typeof body.beatConfig !== "object" || Array.isArray(body.beatConfig)) {
        return privateJson({ error: "Beat configuration must be an object." }, { status: 400 });
      }
      const incoming = body.beatConfig as Record<string, unknown>;
      if (Object.keys(incoming).some((key) => !(key in DEFAULT_BEAT_CONFIG))) {
        return privateJson({ error: "Beat configuration contains an unsupported field." }, { status: 400 });
      }
      for (const [key, value] of Object.entries(incoming)) {
        if (typeof value !== "boolean") return privateJson({ error: `"${key}" must be true or false.` }, { status: 400 });
      }
      const merged = normalizeBeatConfig({ ...existing.beatConfig, ...incoming });
      set.beatConfig = merged;
      changed.push("beatConfig");
    }
    if (!Object.keys(set).length) return privateJson({ error: "There are no supported author fields to update." }, { status: 400 });

    await collections.users.updateOne({ _id: userId }, { $set: set });
    if (changed.length) {
      await recordAdminAction({
        actor: { id: admin.id, name: admin.name, role: admin.role },
        action: "author.role_beat.update",
        targetType: "author",
        targetId: id,
        details: { fields: changed.join(",") },
      });
    }
    return privateJson({ ok: true, updated: changed });
  } catch {
    return privateJson({ error: "Couldn't update this author." }, { status: 503 });
  }
}
