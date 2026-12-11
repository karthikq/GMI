import { NextRequest, NextResponse } from "next/server";
import { isLanguageEnabled } from "@/lib/languages";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const segments = pathname.split("/").filter(Boolean);
  const locale = segments[0];

  if (!isLanguageEnabled(locale ?? "") || locale === "en") {
    if (locale === "en") {
      const destination = request.nextUrl.clone();
      const rest = segments.slice(1);
      destination.pathname =
        rest.length === 2 && rest[0] === "india"
          ? `/article/${rest[1]}`
          : rest.length === 2 && rest[0] === "article"
            ? `/article/${rest[1]}`
            : `/${rest.join("/")}`;
      return NextResponse.redirect(destination);
    }
    return NextResponse.next();
  }

  if (isLanguageEnabled(locale) && locale !== "en") {
    const destination = request.nextUrl.clone();
    const rest = segments.slice(1);
    destination.pathname =
      rest.length === 2 && rest[0] === "india"
        ? `/article/${rest[1]}`
        : rest.length === 2 && rest[0] === "article"
          ? `/article/${rest[1]}`
          : `/${rest.join("/")}`;
    return NextResponse.redirect(destination);
  }
}

export const config = {
  matcher: [
    "/((?!api|_next|.*\\..*).*)",
  ],
};
