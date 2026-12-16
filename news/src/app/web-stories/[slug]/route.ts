import { connection } from "next/server";
import { getPublicWebStory, renderAmpStory } from "@/lib/webStories";

type Props = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Props) {
  await connection();
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug)) return new Response("Not found", { status: 404 });
  const story = await getPublicWebStory(slug);
  if (!story) return new Response("Not found", { status: 404 });
  return new Response(renderAmpStory(story), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
