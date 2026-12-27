import { createElement } from "react";
import { Body, Head, Html } from "@react-email/components";
import { render } from "@react-email/render";
import EditionEmail from "../src/components/email/formats";
import { RESPONSIVE_CSS } from "../src/components/email/shared";
import type { EditionContent } from "../src/lib/editionContent";
import { normalizeFormatId } from "../src/lib/newsletterFormats";
import AthleticActive from "./templates/health/AthleticActive";
import EditorialNewspaper from "./templates/health/EditorialNewspaper";
import IllustratedWellness from "./templates/health/IllustratedWellness";
import LifestyleHabits from "./templates/health/LifestyleHabits";
import WellnessJournal from "./templates/health/WellnessJournal";
import type {
  AthleticActiveProps,
  EditorialNewspaperProps,
  IllustratedWellnessProps,
  LifestyleHabitsProps,
  WellnessJournalProps,
} from "./types/healthEditions";
import {
  buildAthleticActiveProps,
  buildHealthNewspaperProps,
  buildIllustratedWellnessProps,
  buildLifestyleHabitsProps,
  buildWellnessJournalProps,
} from "./healthContent";
import WelcomeEmail, { type WelcomeEmailProps } from "./templates/WelcomeEmail";

export type ExistingNewsletterData = {
  content: EditionContent;
  logoSrc?: string;
  unsubscribeUrl?: string;
  webUrl?: string;
};

export type NewsletterRenderData =
  | WelcomeEmailProps
  | ExistingNewsletterData
  | EditorialNewspaperProps
  | LifestyleHabitsProps
  | IllustratedWellnessProps
  | AthleticActiveProps
  | WellnessJournalProps;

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

  if (templateId === "health-newspaper") {
    const props = "content" in data ? buildHealthNewspaperProps(data) : data;
    if (!("issueNumber" in props)) {
      throw new Error("The health newspaper newsletter requires newspaper edition data.");
    }
    return await render(createElement(EditorialNewspaper, props));
  }

  if (templateId === "health-lifestyle") {
    const props = "content" in data ? buildLifestyleHabitsProps(data) : data;
    if (!("habits" in props)) {
      throw new Error("The health lifestyle newsletter requires daily habit data.");
    }
    return await render(createElement(LifestyleHabits, props));
  }

  if (templateId === "health-wellness-monthly") {
    const props = "content" in data ? buildIllustratedWellnessProps(data) : data;
    if (!("monthLabel" in props)) {
      throw new Error("The monthly wellness newsletter requires monthly edition data.");
    }
    return await render(createElement(IllustratedWellness, props));
  }

  if (templateId === "health-athletic") {
    const props = "content" in data ? buildAthleticActiveProps(data) : data;
    if (!("blocks" in props)) {
      throw new Error("The athletic wellness newsletter requires its activity blocks.");
    }
    return await render(createElement(AthleticActive, props));
  }

  if (templateId === "health-journal") {
    const props = "content" in data ? buildWellnessJournalProps(data) : data;
    if (!("journalTitle" in props)) {
      throw new Error("The wellness journal newsletter requires journal data.");
    }
    return await render(createElement(WellnessJournal, props));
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
