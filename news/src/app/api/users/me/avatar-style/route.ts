import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { ObjectId } from "mongodb";
import { AVATAR_STYLES, type AvatarStyle } from "@/lib/generateAvatarSvg";
import { createAvatarSeed, createRegeneratedAvatarSeed, getAvatarStyle } from "@/lib/avatarSeed";

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  let body: { style?: unknown; regenerate?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const requestedStyle = typeof body.style === "string" ? body.style : "";
  const regenerate = body.regenerate === true;
  if (requestedStyle && !AVATAR_STYLES.includes(requestedStyle as AvatarStyle)) {
    return NextResponse.json({ error: "Invalid avatar style." }, { status: 400 });
  }

  await connect();
  const seed = regenerate
    ? createRegeneratedAvatarSeed(user.id)
    : user.avatarSeed || createAvatarSeed(user.email || user.id);
  const style = requestedStyle
    ? requestedStyle as AvatarStyle
    : regenerate
      ? getAvatarStyle(seed)
      : getAvatarStyle(seed);
  const existing = await collections.users.findOne(
    { _id: new ObjectId(user.id) },
    { projection: { avatarUrl: 1 } },
  );
  const avatarType = typeof existing?.avatarUrl === "string" && existing.avatarUrl
    ? "uploaded"
    : "generated";

  await collections.users.updateOne(
    { _id: new ObjectId(user.id) },
    {
      $set: {
        avatarSeed: seed,
        avatarStyle: style,
        avatarType,
        updatedAt: new Date(),
      },
    },
  );

  return NextResponse.json({ ok: true, avatarSeed: seed, avatarStyle: style, avatarType });
}