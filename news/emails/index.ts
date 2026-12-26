import { createElement } from "react";
import { Body, Head, Html } from "@react-email/components";
import { render } from "@react-email/render";
import EditionEmail from "../src/components/email/formats";
import { RESPONSIVE_CSS } from "../src/components/email/shared";
import type { EditionContent } from "../src/lib/editionContent";
import { normalizeFormatId } from "../src/lib/newsletterFormats";
import WelcomeEmail, { type WelcomeEmailProps } from "./templates/WelcomeEmail";

export type ExistingNewsletterData = {
  content: EditionContent;
  logoSrc?: string;
  unsubscribeUrl?: string;
  webUrl?: string;
};

export type NewsletterRenderData = WelcomeEmailProps | ExistingNewsletterData;

export async function renderNewsletter(templateId: string, data: NewsletterRenderData): Promise<string> {
  if (templateId === "welcome") {
    if (
      !("name" in data)
      || typeof data.name !== "string"
      || !data.siteUrl
      || !data.preferencesUrl
      || !data.viewInBrowserUrl
      || !data.unsubscribeUrl
    ) {
      throw new Error("The welcome email requires a recipient name and all link URLs.");
    }
    return await render(createElement(WelcomeEmail, {
      ...data,
      name: data.name.trim() || "there",
    }));
  }

  if (!("content" in data)) {
    throw new Error(`The ${templateId} newsletter requires edition content.`);
  }
  return await render(
    createElement(
      Html,
      null,
      createElement(
        Head,
        null,
        createElement("meta", { charSet: "utf-8" }),
        createElement("meta", { name: "viewport", content: "width=device-width, initial-scale=1" }),
        createElement("style", null, RESPONSIVE_CSS),
      ),
      createElement(
        Body,
        { style: { margin: 0, padding: 0, background: "#E9E7E1" } },
        createElement(EditionEmail, {
          format: normalizeFormatId(templateId),
          c: data.content,
          logoSrc: data.logoSrc,
          unsubscribeUrl: data.unsubscribeUrl,
          webUrl: data.webUrl,
        }),
      ),
    ),
  );
}
