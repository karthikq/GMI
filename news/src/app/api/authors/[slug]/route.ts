import { ObjectId } from "mongodb";
import { err } from "@/lib/notifications/http";
import { fetchAuthorPage, resolveEditorialAuthor } from "@/lib/queries";
import { followerCount } from "@/lib/follows";
import { collections, connect } from "@/lib/db";
import { boundedInteger } from "@/lib/apiParams";
import {
  DEFAULT_BEAT_CONFIG,
  DEFAULT_BEAT_DATA,
  normalizeBeatConfig,
  normalizeBeatData,
  isAuthorBeat,
} from "@/lib/authorBeats";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params;
  const slug = rawSlug.trim().toLowerCase();
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return err("Author not found.", 404);

  const url = new URL(request.url);
  const tab = url.searchParams.get("tab");
  const beat = url.searchParams.get("beat") ?? undefined;
  if (beat && !isAuthorBeat(beat)) return err("Choose a valid beat.", 400);
  const page = boundedInteger(url.searchParams.get("page"), 1, 1, 1_000_000);
  const pageSize = boundedInteger(url.searchParams.get("pageSize") ?? url.searchParams.get("limit"), 12, 1, 50);

  try {
    await connect();
    const author = await resolveEditorialAuthor(slug);
    if (!author) return err("Author not found.", 404);
    const [pageData, user, followers] = await Promise.all([
      fetchAuthorPage(slug, {
        page,
        pageSize,
        sort: tab === "popular" ? "popular" : "latest",
        beat,
      }),
      collections.users.findOne(
        { _id: new ObjectId(author.userId) },
        { projection: { beat: 1, beatConfig: 1, beatData: 1, secondaryBeats: 1 } },
      ),
      followerCount(slug),
    ]);
    if (!pageData) return err("Author not found.", 404);

    return Response.json(
      {
        ...pageData,
        profile: {
          ...pageData.profile,
          beat: isAuthorBeat(user?.beat) ? user.beat : "general",
          secondaryBeats: Array.isArray(user?.secondaryBeats)
            ? user.secondaryBeats.filter((value): value is string => typeof value === "string")
            : [],
          beatConfig: normalizeBeatConfig(user?.beatConfig ?? DEFAULT_BEAT_CONFIG),
          beatData: normalizeBeatData(user?.beatData ?? DEFAULT_BEAT_DATA),
          followerCount: followers,
        },
        pagination: { page, pageSize, total: pageData.total, pages: pageData.pages },
      },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
    );
  } catch {
    return err("Couldn't load this author.", 503);
  }
}
