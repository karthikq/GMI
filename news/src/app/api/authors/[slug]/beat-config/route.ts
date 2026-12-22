import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { resolveEditorialAuthor } from "@/lib/queries";
import { err } from "@/lib/notifications/http";
import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import {
  DEFAULT_BEAT_CONFIG,
  cleanStringList,
  normalizeBeatConfig,
  normalizeBeatData,
} from "@/lib/authorBeats";

export async function PATCH(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!isSameOriginJsonPost(request)) return privateJson({ error: "Request rejected." }, { status: 403 });
  const current = await getSessionUser();
  if (!current) return err("Sign in to continue.", 401);

  const { slug: rawSlug } = await params;
  const slug = rawSlug.trim().toLowerCase();
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return err("Author not found.", 404);
  const body = await readSmallJson(request);
  if (!body) return err("Invalid request.", 400);

  try {
    await connect();
    const author = await resolveEditorialAuthor(slug);
    if (!author) return err("Author not found.", 404);
    if (current.role !== "admin" && current.id !== author.userId) {
      return err("You don't have permission to update this author.", 403);
    }
    const userId = new ObjectId(author.userId);
    const user = await collections.users.findOne(
      { _id: userId },
      { projection: { beat: 1, beatConfig: 1, beatData: 1 } },
    );
    if (!user) return err("Author not found.", 404);

    const set: Record<string, unknown> = {};
    if (Object.hasOwn(body, "beatConfig")) {
      if (!body.beatConfig || typeof body.beatConfig !== "object" || Array.isArray(body.beatConfig)) {
        return err("Beat configuration must be an object.", 400);
      }
      const incoming = body.beatConfig as Record<string, unknown>;
      const merged = normalizeBeatConfig({ ...DEFAULT_BEAT_CONFIG, ...user.beatConfig, ...incoming });
      for (const key of Object.keys(DEFAULT_BEAT_CONFIG) as (keyof typeof DEFAULT_BEAT_CONFIG)[]) {
        if (Object.hasOwn(incoming, key) && typeof incoming[key] !== "boolean") {
          return err(`"${key}" must be true or false.`, 400);
        }
        if (Object.hasOwn(incoming, key)) set[`beatConfig.${key}`] = merged[key];
      }
      if (Object.keys(incoming).some((key) => !(key in DEFAULT_BEAT_CONFIG))) {
        return err("Beat configuration contains an unsupported field.", 400);
      }
    }
    if (Object.hasOwn(body, "beatData")) {
      if (!body.beatData || typeof body.beatData !== "object" || Array.isArray(body.beatData)) {
        return err("Beat data must be an object.", 400);
      }
      const incoming = body.beatData as Record<string, unknown>;
      if (Object.hasOwn(incoming, "trackedTickers")) {
        if (!Array.isArray(incoming.trackedTickers) || incoming.trackedTickers.some((value) => typeof value !== "string")) {
          return err("trackedTickers must be an array of strings.", 400);
        }
        const values = cleanStringList(incoming.trackedTickers, 50, 20);
        if (!values) return err("trackedTickers must be an array of strings.", 400);
        set["beatData.trackedTickers"] = [...new Set(values.map((value) => value.toUpperCase()))];
      }
      if (Object.hasOwn(incoming, "cityDesks")) {
        if (!Array.isArray(incoming.cityDesks) || incoming.cityDesks.some((value) => typeof value !== "string")) {
          return err("cityDesks must be an array of strings.", 400);
        }
        const values = cleanStringList(incoming.cityDesks, 30, 60);
        if (!values) return err("cityDesks must be an array of strings.", 400);
        set["beatData.cityDesks"] = values;
      }
      if (Object.hasOwn(incoming, "seriesTag")) {
        if (typeof incoming.seriesTag !== "string") return err("seriesTag must be a string.", 400);
        set["beatData.seriesTag"] = incoming.seriesTag.trim().slice(0, 80);
      }
      if (Object.keys(incoming).some((key) => !["trackedTickers", "cityDesks", "seriesTag"].includes(key))) {
        return err("Beat data contains an unsupported field.", 400);
      }
    }
    if (Object.keys(body).some((key) => !["beatConfig", "beatData"].includes(key))) {
      return err("Only beatConfig and beatData can be updated here.", 400);
    }
    if (!Object.keys(set).length) return err("There are no supported author settings to update.", 400);

    await collections.users.updateOne({ _id: userId }, { $set: set });
    const updated = await collections.users.findOne(
      { _id: userId },
      { projection: { beat: 1, secondaryBeats: 1, beatConfig: 1, beatData: 1 } },
    );
    return privateJson({
      beatConfig: normalizeBeatConfig(updated?.beatConfig),
      beatData: normalizeBeatData(updated?.beatData),
    });
  } catch {
    return err("Couldn't update author settings.", 503);
  }
}
