import { ObjectId } from "mongodb";
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { isLanguageEnabled } from "@/lib/languages";
import { getRegionInfo } from "@/lib/region";

export async function GET() {
  const [store, user, region] = await Promise.all([
    cookies(),
    getSessionUser(),
    getRegionInfo(),
  ]);
  const language = isLanguageEnabled(store.get("locale")?.value ?? "")
    ? store.get("locale")?.value
    : "en";
  const preferences = user?.preferences ?? {
    language,
    region: region.state ?? null,
    country: region.country ?? null,
    languagePromptDismissed: false,
  };
  if (user && typeof preferences.language === "string" && isLanguageEnabled(preferences.language)) {
    store.set("locale", preferences.language, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }
  return Response.json({
    preferences,
    recommendation:
      region.isIndian && !preferences.languagePromptDismissed
        ? region.suggestedLanguages.find((item) => item !== preferences.language) ?? null
        : null,
  });
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null) as {
    language?: string;
    region?: string | null;
    country?: string | null;
    languagePromptDismissed?: boolean;
  } | null;
  if (!body || typeof body.language !== "string" || !isLanguageEnabled(body.language)) {
    return Response.json({ error: "Unsupported language." }, { status: 400 });
  }

  const preferences = {
    language: body.language,
    region: typeof body.region === "string" ? body.region : null,
    country: typeof body.country === "string" ? body.country : null,
    languagePromptDismissed: Boolean(body.languagePromptDismissed),
  };

  const store = await cookies();
  store.set("locale", preferences.language, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  const user = await getSessionUser();
  if (user) {
    await connect();
    await collections.users.updateOne(
      { _id: new ObjectId(user.id) },
      {
        $set: {
          preferences,
          preferredLanguage: preferences.language,
        },
      },
    );
  }

  return Response.json({ preferences });
}
