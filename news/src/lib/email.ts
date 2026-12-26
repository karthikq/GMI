import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ObjectId } from "mongodb";
import { BUSINESS_DETAILS } from "@/lib/business";
import { createElement } from "react";
import EditionEmail from "@/components/email/formats";
import { RESPONSIVE_CSS } from "@/components/email/shared";
import { selectEditionArticles } from "./articleSelection";
import { collections, connect } from "./db";
import { buildEditionContent, editionPlainText, type EditionContent } from "./editionContent";
import { articlesBySlugs } from "./issue";
import { seedTemplates, type LetterTemplate } from "./letterTemplates";
import type { Newsletter } from "./newsletters";
import { NEWSLETTERS } from "./newsletters";
import { normalizeFormatId } from "./newsletterFormats";
import type { Plan } from "./plans";
import { recordDelivery } from "./queries";
import { NEWSROOM_ROLE_DESCRIPTIONS } from "./roles";
import { publicAppUrl } from "./authRequest";

const TAGLINE = "World · Business · Culture — Reported with care";
const escape = (value: string) =>
  value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// The logo travels inside the email as an inline attachment (cid:logo.png) so
// clients render it even when SITE_URL isn't publicly reachable — a localhost
// URL can't be fetched by Gmail's image proxy.
let logoBase64: string | null | undefined;
function logoContent(): string | null {
  if (logoBase64 === undefined) {
    try {
      logoBase64 = readFileSync(path.join(process.cwd(), "public", "logo.png")).toString("base64");
    } catch {
      logoBase64 = null;
    }
  }
  return logoBase64;
}

function logoForEmail(siteUrl: string): { src: string; attachment?: { content: string; name: string }[] } {
  const content = logoContent();
  return content
    ? { src: "cid:logo.png", attachment: [{ content, name: "logo.png" }] }
    : { src: `${siteUrl}/logo.png` };
}

function transactionalSender(extra?: { senderEmail?: string; senderName?: string }) {
  return {
    name: extra?.senderName
      || process.env.BREVO_SENDER_NAME
      || "Good Morning Indian",
    email: extra?.senderEmail
      || process.env.BREVO_SENDER_EMAIL
      || BUSINESS_DETAILS.email,
  };
}

function welcomeHtml(name: string, siteUrl: string): string {
  const safeName = escape(name.trim() || "there");
  const briefingUrl = escape(`${siteUrl}/`);
  const preferencesUrl = escape(`${siteUrl}/profile?view=reader`);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Welcome to Good Morning Indian</title>
</head>
<body style="margin:0;padding:0;background-color:#FAF8F5;color:#181818;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF8F5;padding:40px 16px">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #EAE5DC;border-radius:10px;overflow:hidden">
          <tr>
            <td style="padding:36px 40px 22px">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:21px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#111111">
                Good Morning Indian
              </div>
              <div style="margin-top:10px;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#A82420">
                World &middot; Business &middot; Culture &mdash; Reported with Care
              </div>
              <div style="margin-top:22px;border-bottom:1px solid #EFECE6"></div>
            </td>
          </tr>
          <tr>
            <td style="padding:10px 40px 28px">
              <h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:34px;line-height:1.15;font-weight:700;color:#111111">
                Welcome, ${safeName}
              </h1>
              <p style="margin:0;font-size:15px;line-height:1.6;color:#3F3B36">
                Thanks for joining Good Morning Indian. Your account is ready &mdash; dive into today&rsquo;s edition, follow the desks you care about, and save the stories that matter to you.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 30px">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF8F5;border:1px solid #EAE5DC;border-radius:8px">
                <tr>
                  <td style="padding:24px 26px">
                    <div style="margin-bottom:16px;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#B36A66">
                      Start Here
                    </div>
                    <div style="margin-bottom:24px">
                      <a href="${briefingUrl}" style="display:inline-block;padding:12px 24px;border-radius:6px;background-color:#B4231F;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600">
                        Read Today&rsquo;s Edition &rarr;
                      </a>
                    </div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="32" valign="top" style="padding-bottom:16px">
                          <div style="width:22px;height:22px;line-height:22px;border-radius:50%;background-color:#EAE5DC;color:#5A554E;text-align:center;font-size:12px;font-weight:600">1</div>
                        </td>
                        <td valign="top" style="padding-bottom:16px">
                          <div style="margin-bottom:2px;color:#181818;font-size:14px;font-weight:700">1. Explore today&rsquo;s top stories</div>
                          <div style="color:#5C5750;font-size:13px;line-height:1.45">Get caught up with the essential daily dispatches.</div>
                        </td>
                      </tr>
                      <tr>
                        <td width="32" valign="top" style="padding-bottom:16px">
                          <div style="width:22px;height:22px;line-height:22px;border-radius:50%;background-color:#EAE5DC;color:#5A554E;text-align:center;font-size:12px;font-weight:600">2</div>
                        </td>
                        <td valign="top" style="padding-bottom:16px">
                          <div style="margin-bottom:2px;color:#181818;font-size:14px;font-weight:700">2. Customize your desks</div>
                          <div style="color:#5C5750;font-size:13px;line-height:1.45">Follow specific beats: Business, Tech, Culture, and World.</div>
                        </td>
                      </tr>
                      <tr>
                        <td width="32" valign="top">
                          <div style="width:22px;height:22px;line-height:22px;border-radius:50%;background-color:#EAE5DC;color:#5A554E;text-align:center;font-size:12px;font-weight:600">3</div>
                        </td>
                        <td valign="top">
                          <div style="margin-bottom:2px;color:#181818;font-size:14px;font-weight:700">3. Manage your notifications</div>
                          <div style="color:#5C5750;font-size:13px;line-height:1.45">Choose your preferred briefing times and digests.</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 28px;color:#3F3B36;font-size:14px;line-height:1.6">
              See you in the morning briefing,<br />
              The Good Morning Indian team
            </td>
          </tr>
          <tr>
            <td style="padding:18px 40px 32px;border-top:1px solid #EFECE6;color:#6E685F;font-size:12px;line-height:1.6">
              <div style="margin-bottom:8px">
                <a href="${preferencesUrl}" style="color:#6E685F;text-decoration:none">Preferences</a>
                &nbsp;&middot;&nbsp;
                <a href="${briefingUrl}" style="color:#6E685F;text-decoration:none">Visit Good Morning Indian</a>
              </div>
              <div style="color:#8A8379;font-size:11px">
                You are receiving this email because you created a Good Morning Indian account.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function authEmailHtml(input: {
  title: string;
  intro: string;
  actionLabel: string;
  actionUrl: string;
  expiry: string;
  securityNotice: string;
  logoUrl: string;
}): string {
  const safeTitle = escape(input.title);
  const safeIntro = escape(input.intro);
  const safeAction = escape(input.actionLabel);
  const safeExpiry = escape(input.expiry);
  const safeNotice = escape(input.securityNotice);
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f5f4f0">
  <div style="max-width:560px;margin:0 auto;padding:40px 24px;font-family:Arial,Helvetica,sans-serif;color:#14171c">
    <img src="${input.logoUrl}" alt="Good Morning Indian" width="190" style="display:block;margin-bottom:28px" />
    <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#c8102e">${TAGLINE}</p>
    <h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:30px;font-weight:600">${safeTitle}</h1>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#4a5059">${safeIntro}</p>
    <p style="margin:0 0 24px;text-align:center">
      <a href="${input.actionUrl}" style="display:inline-block;padding:14px 24px;border-radius:6px;background:#c8102e;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none">${safeAction}</a>
    </p>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#7a808a">${safeExpiry}</p>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#7a808a">${safeNotice}</p>
    <p style="margin:0;font-size:12px;line-height:1.6;color:#7a808a">
      If the button doesn't work, copy this link:<br />
      <a href="${input.actionUrl}" style="color:#c8102e">${input.actionUrl}</a>
    </p>
  </div>
</body></html>`;
}

function newsletterConfirmHtml(letterName: string, cadence: string, logoUrl: string, siteUrl: string): string {
  const safeName = escape(letterName);
  const safeCadence = escape(cadence);
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f5f4f0">
  <div style="max-width:560px;margin:0 auto;padding:40px 24px;font-family:Arial,Helvetica,sans-serif;color:#14171c">
    <img src="${logoUrl}" alt="Good Morning Indian" width="190" style="display:block;margin-bottom:28px" />
    <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#c8102e">${TAGLINE}</p>
    <h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:30px;font-weight:600">You&rsquo;re subscribed.</h1>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#4a5059">
      Thanks for joining <strong>${safeName}</strong>. Your first edition is on
      its way — keep an eye on your inbox.
    </p>
    <div style="margin:28px 0;padding:22px;border:1px solid #dcdad3;background:#ffffff;text-align:center">
      <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#7a808a">Your newsletter</p>
      <p style="margin:6px 0;font-family:Georgia,serif;font-size:22px;font-weight:700;color:#14171c">${safeName}</p>
      <p style="margin:0;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#7a808a">Arrives ${safeCadence}</p>
    </div>
    <p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#7a808a">
      Changed your mind? Manage your picks any time on the
      <a href="${siteUrl}/newsletters" style="color:#c8102e">newsletters page</a>.
    </p>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#7a808a">
      See you in your inbox,<br />The Good Morning Indian team
    </p>
  </div>
</body></html>`;
}

function planConfirmHtml(name: string, plan: Plan, siteUrl: string, logoUrl: string): string {
  const safeName = escape(name);
  const features = plan.features
    .filter((feature) => feature.included)
    .map(
      (feature) =>
        `<li style="margin:0 0 8px;font-size:14px;color:#4a5059">&#10003;&nbsp; ${escape(feature.text)}</li>`,
    )
    .join("");
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f5f4f0">
  <div style="max-width:560px;margin:0 auto;padding:40px 24px;font-family:Arial,Helvetica,sans-serif;color:#14171c">
    <img src="${logoUrl}" alt="Good Morning Indian" width="190" style="display:block;margin-bottom:28px" />
    <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#c8102e">${TAGLINE}</p>
    <h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:30px;font-weight:600">Welcome to ${escape(plan.name)}, ${safeName}</h1>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#4a5059">
      Cashfree has confirmed your Autopay mandate. Your subscription is active —
      everything in your plan is unlocked from this edition onward. The monthly
      plan charge is billed separately; no plan charge was collected during mandate setup.
      Thanks for supporting independent journalism.
    </p>
    <div style="margin:28px 0;padding:22px;border:1px solid #dcdad3;background:#ffffff;text-align:center">
      <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#7a808a">Your plan</p>
      <p style="margin:6px 0;font-family:Georgia,serif;font-size:22px;font-weight:700;color:#14171c">${escape(plan.name)}</p>
      <p style="margin:0;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#7a808a">${escape(plan.price)} · ${escape(plan.term)}</p>
      <ul style="margin:16px 0 0;padding:0;list-style:none;text-align:left">
        ${features}
      </ul>
    </div>
    <p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#7a808a">
      Desk-edition newsletters are included now — pick yours on the
      <a href="${siteUrl}/newsletters" style="color:#c8102e">newsletters page</a>,
      and manage or cancel your plan any time from
      <a href="${siteUrl}/subscribe" style="color:#c8102e">your subscription page</a>.
      Verified charges and receipts appear in
      <a href="${siteUrl}/profile/billing" style="color:#c8102e">billing history</a>.
    </p>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#7a808a">
      See you in the morning,<br />The Good Morning Indian team
    </p>
  </div>
</body></html>`;
}

// What happened to an attempted send, recorded on the deliveries collection so
// the admin dashboard can show it. "skipped" means the local dev no-op.
export type SendStatus = "sent" | "skipped" | "failed";

// ── Edition rendering ─────────────────────────────────────────────────────
// One rendering service for subscriber previews, admin previews, test sends
// and real deliveries: EditionContent (articles + optional blocks) → the
// React format components (table layouts, inline CSS) → static markup.

// The template behind a letter id — DB doc first, seeded defaults otherwise.
// Kept local to avoid a deliveryEngine ↔ email import cycle.
async function templateForLetter(letterId: string): Promise<LetterTemplate | undefined> {
  try {
    await connect();
    const doc = await collections.letterTemplates.findOne({ id: letterId });
    if (doc) return doc as unknown as LetterTemplate;
  } catch {}
  return seedTemplates().find((t) => t.id === letterId);
}

async function renderEdition(content: EditionContent, format: string, logoSrc?: string, unsubscribeUrl?: string, webUrl?: string): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(
    createElement(EditionEmail, { format: normalizeFormatId(format), c: content, logoSrc, unsubscribeUrl, webUrl }),
  );
}

async function editionHtmlDocument(content: EditionContent, format: string, logoSrc: string | undefined, unsubscribeUrl?: string, webUrl?: string): Promise<string> {
  const body = await renderEdition(content, format, logoSrc, unsubscribeUrl, webUrl);
  return `<!doctype html>
<html><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>${RESPONSIVE_CSS}</style>
</head><body style="margin:0;padding:0;background:#E9E7E1">${body}</body></html>`;
}

// A delivered newsletter issue: real stories rendered in the format the
// reader picked on /newsletters.
async function newsletterIssueHtml(
  letter: Newsletter,
  issueDate: string,
  format: string | undefined,
  logoUrl: string,
  siteUrl: string,
  template?: LetterTemplate,
): Promise<{ html: string; text: string }> {
  const resolved = template ?? (await templateForLetter(letter.id));
  const picks = resolved ? await selectEditionArticles(resolved).catch(() => null) : null;
  const articles = picks ? await articlesBySlugs(picks.slugs).catch(() => []) : [];
  const content = await buildEditionContent({
    letter,
    editionDate: issueDate,
    articles,
    siteUrl,
    ...(resolved ? { template: resolved } : {}),
  });
  return {
    html: await editionHtmlDocument(content, normalizeFormatId(format), logoUrl),
    text: editionPlainText(content),
  };
}

export type BrevoResult = {
  // "sent" 2xx with messageId · "failed" definitive rejection · "skipped" no
  // API key (dev) · "ambiguous" timeout/network failure where the provider
  // may already hold the message — never auto-resend those.
  outcome: "sent" | "failed" | "skipped" | "ambiguous";
  messageId?: string;
  providerStatus?: number;
  providerCode?: string;
  detail?: string;
  retryable: boolean;
  retryAfterSec?: number;
};

// Sends a transactional email via Brevo and reports everything the queue
// needs: message id for webhooks, Retry-After for rate limits, and a timeout
// so a hung provider can't stall the scheduler run.
export async function sendViaBrevoDetailed(
  to: string,
  name: string | undefined,
  subject: string,
  html: string,
  attachment?: { content: string; name: string }[],
  extra?: {
    tags?: string[];
    headers?: Record<string, string>;
    text?: string;
    replyTo?: { email: string; name?: string };
    senderEmail?: string;
    senderName?: string;
  },
): Promise<BrevoResult> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    console.log(`[email] BREVO_API_KEY not set — skipped "${subject}" to ${to}`);
    return { outcome: "skipped", detail: "BREVO_API_KEY not configured.", retryable: false };
  }

  // EMAIL_DRY_RUN=true renders and records everything but never calls Brevo —
  // use it for development and smoke tests so no real mail leaves the account.
  if (process.env.EMAIL_DRY_RUN === "true") {
    console.log(`[email] dry run — skipped "${subject}" to ${to}`);
    return { outcome: "skipped", detail: "EMAIL_DRY_RUN", retryable: false };
  }
  let response: Response;
  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: transactionalSender(extra),
        to: [{ email: to, ...(name ? { name } : {}) }],
        subject,
        htmlContent: html,
        ...(extra?.text ? { textContent: extra.text } : {}),
        ...(attachment ? { attachment } : {}),
        ...(extra?.tags ? { tags: extra.tags } : {}),
        ...(extra?.headers ? { headers: extra.headers } : {}),
        ...(extra?.replyTo ? { replyTo: extra.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    // Timeout or network failure — the request may still have landed. The
    // caller marks this ambiguous and reconciles instead of resending.
    return {
      outcome: "ambiguous",
      detail: error instanceof Error ? error.message : "network failure",
      retryable: false,
    };
  }
  const retryAfter = Number(response.headers.get("retry-after"));
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    let code: string | undefined;
    try {
      code = JSON.parse(body)?.code;
    } catch {}
    const retryable = response.status === 429 || response.status >= 500;
    console.warn(`[email] "${subject}" to ${to} failed: ${response.status} ${body}`);
    return {
      outcome: "failed",
      providerStatus: response.status,
      providerCode: code,
      detail: `Brevo ${response.status}${code ? ` ${code}` : ""}: ${body.slice(0, 200)}`,
      retryable,
      retryAfterSec: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    };
  }
  let messageId: string | undefined;
  try {
    messageId = (await response.json())?.messageId;
  } catch {}
  return { outcome: "sent", messageId, providerStatus: response.status, retryable: false };
}

export async function sendPriceAlertEmail(input: {
  to: string;
  name?: string;
  displayName: string;
  condition: "above" | "below" | "crosses";
  targetPrice: number;
  triggeredPrice: number;
  currency: string;
  href: string;
}): Promise<BrevoResult> {
  const condition = input.condition === "above" ? "rose above" :
    input.condition === "below" ? "fell below" : "crossed";
  const formatter = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2 });
  const html = `<!doctype html><html><body style="margin:0;background:#faf9f6;color:#1a1a1a;font-family:Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px">
    <div style="height:4px;background:#b51032"></div>
    <div style="padding:28px;border:1px solid #e2ddd5;background:#fff">
      <p style="margin:0 0 8px;color:#b51032;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase">Good Morning Indian · Markets</p>
      <h1 style="margin:0 0 18px;font-family:Georgia,serif;font-size:30px">Price alert triggered</h1>
      <p style="line-height:1.6">${input.displayName} ${condition} your target.</p>
      <table style="width:100%;border-collapse:collapse;margin:20px 0">
        <tr><td style="padding:10px;border-bottom:1px solid #e2ddd5">Condition</td><td style="padding:10px;border-bottom:1px solid #e2ddd5;text-align:right">${input.condition}</td></tr>
        <tr><td style="padding:10px;border-bottom:1px solid #e2ddd5">Target</td><td style="padding:10px;border-bottom:1px solid #e2ddd5;text-align:right">${input.currency} ${formatter.format(input.targetPrice)}</td></tr>
        <tr><td style="padding:10px;border-bottom:1px solid #e2ddd5">Triggered at</td><td style="padding:10px;border-bottom:1px solid #e2ddd5;text-align:right">${input.currency} ${formatter.format(input.triggeredPrice)}</td></tr>
      </table>
      <a href="${input.href}" style="display:inline-block;padding:12px 18px;background:#b51032;color:#fff;text-decoration:none;font-weight:700">View instrument</a>
    </div>
  </div></body></html>`;
  return sendViaBrevoDetailed(
    input.to,
    input.name,
    `Price alert: ${input.displayName}`,
    html,
    undefined,
    { tags: ["market-price-alert"] },
  );
}

// Sends a transactional email via Brevo. No-ops (with a log) when
// BREVO_API_KEY isn't configured, so local dev doesn't fail.
async function sendViaBrevo(
  to: string,
  name: string | undefined,
  subject: string,
  html: string,
  attachment?: { content: string; name: string }[],
  extra?: {
    senderEmail?: string;
    senderName?: string;
  },
): Promise<SendStatus> {
  const result = await sendViaBrevoDetailed(to, name, subject, html, attachment, extra);
  return result.outcome === "ambiguous" ? "failed" : result.outcome;
}

async function sendAuthEmail(
  to: string,
  name: string,
  subject: string,
  html: string,
  attachment?: { content: string; name: string }[],
): Promise<void> {
  const result = await sendViaBrevoDetailed(
    to,
    name,
    subject,
    html,
    attachment,
    {
      senderEmail: process.env.AUTH_EMAIL_FROM?.trim() || undefined,
      senderName: "Good Morning Indian Accounts",
    },
  );
  if (result.outcome !== "sent") {
    console.error("[auth-email] Transactional delivery did not succeed.", {
      outcome: result.outcome,
      providerStatus: result.providerStatus,
      providerCode: result.providerCode,
    });
    throw new Error(`Authentication email delivery was ${result.outcome}.`);
  }
}

// Sends the welcome email via Brevo's transactional API. No-ops (with a log)
// when BREVO_API_KEY isn't configured, so local dev doesn't fail.
// Delivers a /contact-us message to the newsroom inbox with the sender's
// address in Reply-To so the desk can answer straight from the mail client.
// Returns the Brevo outcome — the action records whether the note actually
// left the server instead of claiming success blindly.
export async function sendContactInboxEmail(input: {
  inboxes: string[];
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
}): Promise<BrevoResult> {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const html = `<h2>New ${esc(input.category)} message</h2>
<p><strong>From:</strong> ${esc(input.name)} &lt;${esc(input.email)}&gt;</p>
<p><strong>Category:</strong> ${esc(input.category)}</p>
<p><strong>Subject:</strong> ${esc(input.subject)}</p>
<hr>
<p style="white-space:pre-wrap">${esc(input.message)}</p>`;
  const results = await Promise.all(
    input.inboxes.map((inbox) =>
      sendViaBrevoDetailed(
        inbox,
        undefined,
        `[Contact:${input.category}] ${input.subject}`,
        html,
        undefined,
        { replyTo: { email: input.email, name: input.name }, tags: ["contact-form"] },
      ),
    ),
  );
  const sentCount = results.filter((result) => result.outcome === "sent").length;
  if (sentCount === results.length) return results[0];
  if (results.some((result) => result.outcome === "ambiguous")) {
    return {
      outcome: "ambiguous",
      detail: `${sentCount}/${results.length} admin recipients accepted the message.`,
      retryable: false,
    };
  }
  if (sentCount > 0) {
    return {
      outcome: "sent",
      detail: `${sentCount}/${results.length} admin recipients accepted the message.`,
      retryable: false,
    };
  }
  if (results.every((result) => result.outcome === "skipped")) return results[0];
  return {
    outcome: "failed",
    detail: `0/${results.length} admin recipients accepted the message.`,
    retryable: results.some((result) => result.retryable),
  };
}

export async function sendWelcomeEmail(to: string, name: string): Promise<void> {
  const siteUrl = publicAppUrl();
  await sendViaBrevo(to, name, "Welcome to Good Morning Indian", welcomeHtml(name, siteUrl));
}

export async function sendVerificationEmail(to: string, name: string, token: string): Promise<void> {
  const siteUrl = publicAppUrl();
  const logo = logoForEmail(siteUrl);
  const actionUrl = `${siteUrl}/verify-email/confirm?token=${encodeURIComponent(token)}`;
  await sendAuthEmail(
    to,
    name,
    "Verify your Good Morning Indian email",
    authEmailHtml({
      title: "Verify your email address",
      intro: `Hi ${name || "there"}, confirm your email address to finish creating your Good Morning Indian account.`,
      actionLabel: "Verify my email",
      actionUrl,
      expiry: "This verification link expires in 24 hours.",
      securityNotice: "If you didn't create this account, you can safely ignore this email.",
      logoUrl: logo.src,
    }),
    logo.attachment,
  );
}

export async function sendEmailChangeVerificationEmail(
  to: string,
  name: string,
  token: string,
): Promise<void> {
  const siteUrl = publicAppUrl();
  const logo = logoForEmail(siteUrl);
  const actionUrl = `${siteUrl}/verify-email/confirm?token=${encodeURIComponent(token)}`;
  await sendAuthEmail(
    to,
    name,
    "Confirm your new Good Morning Indian email",
    authEmailHtml({
      title: "Confirm your new email address",
      intro: `Hi ${name || "there"}, confirm this address to link it to your Good Morning Indian account.`,
      actionLabel: "Confirm email address",
      actionUrl,
      expiry: "This verification link expires in 24 hours.",
      securityNotice: "If you didn't request this change, you can safely ignore this email.",
      logoUrl: logo.src,
    }),
    logo.attachment,
  );
}

export async function sendPasswordResetEmail(to: string, name: string, token: string): Promise<void> {
  const siteUrl = publicAppUrl();
  const logo = logoForEmail(siteUrl);
  const actionUrl = `${siteUrl}/reset-password?token=${encodeURIComponent(token)}`;
  await sendAuthEmail(
    to,
    name,
    "Reset your Good Morning Indian password",
    authEmailHtml({
      title: "Reset your password",
      intro: `Hi ${name || "there"}, use the secure link below to choose a new password.`,
      actionLabel: "Reset my password",
      actionUrl,
      expiry: "This reset link expires in 30 minutes.",
      securityNotice: "If you didn't request a reset, you can safely ignore this email.",
      logoUrl: logo.src,
    }),
    logo.attachment,
  );
}

export async function sendPasswordChangedEmail(to: string, name: string): Promise<void> {
  const siteUrl = publicAppUrl();
  const logo = logoForEmail(siteUrl);
  await sendAuthEmail(
    to,
    name,
    "Your Good Morning Indian password changed",
    authEmailHtml({
      title: "Your password changed",
      intro: `Hi ${name || "there"}, your password was changed successfully. Existing sessions on other devices were revoked.`,
      actionLabel: "Review account security",
      actionUrl: `${siteUrl}/profile/security`,
      expiry: "This security notification was sent because your account password changed.",
      securityNotice: "If this wasn't you, contact support immediately.",
      logoUrl: logo.src,
    }),
    logo.attachment,
  );
}

function newsroomSiteUrl(): string {
  const configured = process.env.SITE_URL ?? "http://localhost:3000";
  try {
    const url = new URL(configured);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.toString().replace(/\/+$/, "");
    }
  } catch {}
  return "http://localhost:3000";
}

function newsroomInvitationHtml(input: {
  name: string;
  role: "admin" | "editor" | "journalist";
  inviterName: string;
  personalMessage?: string;
  expiresAt: Date;
  acceptUrl: string;
  declineUrl: string;
  logoUrl: string;
  siteUrl: string;
}): string {
  const safeName = escape(input.name);
  const safeRole = escape(NEWSROOM_ROLE_DESCRIPTIONS[input.role].title);
  const safeDescription = escape(NEWSROOM_ROLE_DESCRIPTIONS[input.role].description);
  const safeInviter = escape(input.inviterName);
  const safeMessage = input.personalMessage
    ? `<div style="margin:22px 0;padding:16px;border-left:3px solid #c8102e;background:#fff;white-space:pre-wrap">${escape(input.personalMessage)}</div>`
    : "";
  const expiration = escape(
    new Intl.DateTimeFormat("en", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(input.expiresAt),
  );
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f5f4f0">
  <div style="max-width:600px;margin:0 auto;padding:32px 22px;font-family:Arial,Helvetica,sans-serif;color:#14171c">
    <div style="padding:20px 22px;background:#c8102e;color:#fff">
      <img src="${input.logoUrl}" alt="Good Morning Indian" width="172" style="display:block;max-width:100%;height:auto" />
      <p style="margin:16px 0 0;font-size:12px;letter-spacing:1.6px;text-transform:uppercase">Newsroom invitation</p>
    </div>
    <div style="padding:28px 22px;background:#fff">
      <h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:28px;font-weight:600">You&rsquo;re invited to join the newsroom</h1>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.65">Hello ${safeName},</p>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#4a5059">${safeInviter} has invited you to join Good Morning Indian as a <strong>${safeRole}</strong>.</p>
      <div style="margin:20px 0;padding:18px;border:1px solid #e4e0dc;background:#faf9f7">
        <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#7a808a">Role and permissions</p>
        <p style="margin:0;font-size:14px;line-height:1.6;color:#4a5059">${safeDescription}</p>
      </div>
      ${safeMessage}
      <p style="margin:18px 0 5px;font-size:14px;color:#4a5059"><strong>Invited by:</strong> ${safeInviter}</p>
      <p style="margin:0 0 22px;font-size:14px;color:#4a5059"><strong>Invitation expires:</strong> ${expiration} UTC</p>
      <p style="margin:0 0 12px;text-align:center">
        <a href="${input.acceptUrl}" style="display:inline-block;padding:14px 26px;background:#c8102e;color:#fff;text-decoration:none;font-size:15px;font-weight:700">Accept invitation</a>
      </p>
      <p style="margin:0;text-align:center;font-size:13px"><a href="${input.declineUrl}" style="color:#7a2434">Decline invitation</a></p>
      <p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#7a808a">Opening either link will not change your access. You must confirm your choice on the secure invitation page. Newsroom access is granted only after you sign in with the invited email address and explicitly accept.</p>
    </div>
    <div style="padding:18px 22px;font-size:12px;line-height:1.6;color:#7a808a">
      <p style="margin:0 0 8px">If you weren&rsquo;t expecting this invitation, you can ignore this email. Never forward invitation links; they are unique to you.</p>
      <p style="margin:0 0 8px"><a href="${input.siteUrl}" style="color:#c8102e">Good Morning Indian</a></p>
      <p style="margin:0">&copy; ${new Date().getFullYear()} Good Morning Indian. All rights reserved.</p>
    </div>
  </div>
</body></html>`;
}

export async function sendNewsroomInvitationEmail(input: {
  to: string;
  name: string;
  role: "admin" | "editor" | "journalist";
  inviterName: string;
  personalMessage?: string;
  expiresAt: Date;
  token: string;
}): Promise<BrevoResult> {
  const siteUrl = newsroomSiteUrl();
  const tokenPath = `/newsroom/invitation/${encodeURIComponent(input.token)}`;
  const acceptUrl = `${siteUrl}${tokenPath}`;
  const declineUrl = `${acceptUrl}?action=decline`;
  const logo = logoForEmail(siteUrl);
  const description = NEWSROOM_ROLE_DESCRIPTIONS[input.role].description;
  const expiration = new Intl.DateTimeFormat("en", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(input.expiresAt);
  const text = [
    "You're invited to join the Good Morning Indian newsroom",
    "",
    `Hello ${input.name},`,
    `${input.inviterName} invited you to join as ${NEWSROOM_ROLE_DESCRIPTIONS[input.role].title}.`,
    description,
    input.personalMessage ? `\nPersonal message:\n${input.personalMessage}` : "",
    `Invitation expires ${expiration} UTC.`,
    "",
    `Accept invitation: ${acceptUrl}`,
    `Decline invitation: ${declineUrl}`,
    "",
    "Opening a link does not change your access. Confirm your choice on the invitation page. Never forward this unique link.",
    siteUrl,
    `© ${new Date().getFullYear()} Good Morning Indian. All rights reserved.`,
  ]
    .filter(Boolean)
    .join("\n");
  return sendViaBrevoDetailed(
    input.to,
    input.name,
    "You're invited to join the Good Morning Indian newsroom",
    newsroomInvitationHtml({
      ...input,
      acceptUrl,
      declineUrl,
      logoUrl: logo.src,
      siteUrl,
    }),
    logo.attachment,
    { tags: ["newsroom-invitation"], text },
  );
}

export async function sendNewsroomWelcomeEmail(input: {
  to: string;
  name: string;
  role: "admin" | "editor" | "journalist";
}): Promise<BrevoResult> {
  const siteUrl = newsroomSiteUrl();
  const logo = logoForEmail(siteUrl);
  const safeName = escape(input.name);
  const role = NEWSROOM_ROLE_DESCRIPTIONS[input.role];
  const safeRole = escape(role.title);
  const description = escape(role.description);
  const homeUrl = `${siteUrl}/`;
  const guidelinesUrl = `${siteUrl}/editorial-policy`;
  const supportEmail = escape(BUSINESS_DETAILS.email);
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f5f4f0">
  <div style="max-width:600px;margin:0 auto;padding:32px 22px;font-family:Arial,Helvetica,sans-serif;color:#14171c">
    <div style="padding:20px 22px;background:#c8102e"><img src="${logo.src}" alt="Good Morning Indian" width="172" style="display:block;max-width:100%;height:auto" /></div>
    <div style="padding:28px 22px;background:#fff">
      <h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:28px;font-weight:600">Welcome to the newsroom, ${safeName}</h1>
      <p style="font-size:15px;line-height:1.65;color:#4a5059">Your invitation was accepted. Your newsroom role is <strong>${safeRole}</strong>.</p>
      <p style="font-size:14px;line-height:1.65;color:#4a5059">${description}</p>
      <p style="margin:24px 0;text-align:center"><a href="${homeUrl}" style="display:inline-block;padding:14px 26px;background:#c8102e;color:#fff;text-decoration:none;font-size:15px;font-weight:700">Open home page</a></p>
      <h2 style="font-family:Georgia,serif;font-size:19px">Editorial guidelines</h2>
      <p style="font-size:14px;line-height:1.65;color:#4a5059">Verify claims against reliable sources, distinguish fact from opinion, disclose conflicts of interest, and correct errors promptly. Never fabricate quotations, images or data. Please review our <a href="${guidelinesUrl}" style="color:#c8102e">publication policies</a>.</p>
      <p style="font-size:14px;line-height:1.65;color:#4a5059">Available tools include story drafting, media library, story submissions, editorial review and the newsroom dashboard, depending on your role.</p>
      <p style="font-size:13px;line-height:1.6;color:#7a808a">For help, contact <a href="mailto:${supportEmail}" style="color:#c8102e">${supportEmail}</a>.</p>
    </div>
    <p style="padding:0 22px;font-size:12px;color:#7a808a">&copy; ${new Date().getFullYear()} Good Morning Indian. All rights reserved.</p>
  </div>
</body></html>`;
  const text = [
    "Welcome to the Good Morning Indian newsroom!",
    "",
    `Hello ${input.name},`,
    `Your invitation was accepted. Your role is ${role.title}.`,
    role.description,
    `Home page: ${homeUrl}`,
    "",
    "Editorial guidelines: Verify claims against reliable sources, distinguish fact from opinion, disclose conflicts of interest, correct errors promptly, and never fabricate quotations, images or data.",
    `Publication policies: ${guidelinesUrl}`,
    "Available tools include story drafting, the media library, story submissions, editorial review and the newsroom dashboard, depending on your role.",
    `Support: ${BUSINESS_DETAILS.email}`,
    `© ${new Date().getFullYear()} Good Morning Indian. All rights reserved.`,
  ].join("\n");
  return sendViaBrevoDetailed(
    input.to,
    input.name,
    "Welcome to the Good Morning Indian newsroom!",
    html,
    logo.attachment,
    { tags: ["newsroom-welcome"], text },
  );
}

// Confirms a newsletter subscription. Only call when the letter was newly
// added (queries report `added`), so repeat clicks don't resend it. The send
// outcome lands on the deliveries collection for the admin dashboard.
export async function sendNewsletterConfirmEmail(to: string, letterId: string): Promise<void> {
  const letter = NEWSLETTERS.find((item) => item.id === letterId);
  if (!letter) return;
  const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const logo = logoForEmail(siteUrl);
  const status = await sendViaBrevo(
    to,
    undefined,
    `You're subscribed to ${letter.name}`,
    newsletterConfirmHtml(letter.name, letter.cadence, logo.src, siteUrl),
    logo.attachment,
  );
  try {
    await recordDelivery(to, letter.id, status);
  } catch {}
}

// Delivers one newsletter issue. Called by the delivery cron once the letter
// is due for this address; same-day dedupe happens in the caller via
// letterLastSent. Returns the send status so the cron can count outcomes.
export async function sendNewsletterIssueEmail(
  to: string,
  letter: Newsletter,
  issueDate: string,
  format?: string,
): Promise<SendStatus> {
  const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const logo = logoForEmail(siteUrl);
  const { html } = await newsletterIssueHtml(letter, issueDate, format, logo.src, siteUrl);
  const status = await sendViaBrevo(to, undefined, `${letter.name} — ${issueDate}`, html, logo.attachment);
  try {
    await recordDelivery(to, letter.id, status, "issue");
  } catch {}
  return status;
}

// Confirms a paid-plan activation. Sent only when reconcileSubscription first
// flips a mandate to ACTIVE, so webhook/callback retries don't re-mail the
// reader. No-ops in dev without BREVO_API_KEY.
export async function sendPlanConfirmEmail(
  to: string,
  name: string,
  plan: Plan,
): Promise<SendStatus> {
  const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const logo = logoForEmail(siteUrl);
  return sendViaBrevo(
    to,
    name,
    `You're on ${plan.name} — subscription active`,
    planConfirmHtml(name, plan, siteUrl, logo.src),
    logo.attachment,
  );
}

// ── Edition sends + unsubscribe links ──────────────────────────────────────

const unsubSecret = () =>
  process.env.UNSUBSCRIBE_SECRET || process.env.CRON_SECRET || process.env.BREVO_API_KEY || "gmi-dev";

// Signed, unguessable unsubscribe target — no login required. The token binds
// the address to the letter so a leaked link can't unsubscribe anything else.
export function unsubscribeToken(email: string, letterId: string): string {
  return createHmac("sha256", unsubSecret())
    .update(`${email.toLowerCase()}|${letterId}`)
    .digest("base64url")
    .slice(0, 32);
}

export function unsubscribeUrl(email: string, letterId: string): string {
  const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const params = new URLSearchParams({ e: email.toLowerCase(), l: letterId, t: unsubscribeToken(email, letterId) });
  return `${siteUrl}/unsubscribe?${params}`;
}

// Signed "view in browser" link for one frozen edition. The token is the same
// HMAC that guards unsubscribe, so the URL is unguessable without the email —
// which is what keeps premium web editions off the public web. Only real
// edition ids produce a link (test sends and previews omit it).
export function editionWebUrl(email: string, letterId: string, editionId: string): string | undefined {
  if (!ObjectId.isValid(editionId)) return undefined;
  const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const params = new URLSearchParams({ e: email.toLowerCase(), l: letterId, t: unsubscribeToken(email, letterId) });
  return `${siteUrl}/edition/${editionId}?${params}`;
}

// Renders a stored edition into both the HTML document and its text/plain
// alternative — shared by real sends and admin previews.
async function renderEditionBundle(input: {
  letter: Newsletter;
  edition: { editionDate: string; articleSlugs: string[] };
  format?: string;
  logoUrl: string;
  siteUrl: string;
  unsubscribe: string;
  name?: string;
  template?: LetterTemplate;
  webUrl?: string;
}): Promise<{ html: string; text: string }> {
  const articles = await articlesBySlugs(input.edition.articleSlugs).catch(() => []);
  const content = await buildEditionContent({
    letter: input.letter,
    editionDate: input.edition.editionDate,
    articles,
    siteUrl: input.siteUrl,
    ...(input.name ? { name: input.name } : {}),
    ...(input.template ? { template: input.template } : {}),
  });
  return {
    html: await editionHtmlDocument(content, normalizeFormatId(input.format), input.logoUrl, input.unsubscribe, input.webUrl),
    text: editionPlainText(content, input.unsubscribe),
  };
}

// Renders the issue for a frozen edition — the articles stored at generation
// time, never "whatever is newest now". Exported for the admin preview.
export async function editionIssueHtml(
  letter: Newsletter,
  edition: { editionDate: string; articleSlugs: string[] },
  format: string | undefined,
  logoUrl: string,
  siteUrl: string,
  unsubscribe: string,
  template?: LetterTemplate,
): Promise<string> {
  return (
    await renderEditionBundle({ letter, edition, format, logoUrl, siteUrl, unsubscribe, ...(template ? { template } : {}) })
  ).html;
}

// The queue-facing send: renders a stored edition, tags the send with the
// delivery id (returned verbatim in Brevo webhook events) and attaches
// List-Unsubscribe headers for client-level opt-out.
export async function sendEditionEmail(input: {
  to: string;
  name?: string;
  letter: Newsletter;
  edition: { id: string; editionDate: string; articleSlugs: string[] };
  format?: string;
  deliveryId: string;
  letterId: string;
  template?: LetterTemplate;
}): Promise<BrevoResult> {
  const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const logo = logoForEmail(siteUrl);
  const unsubscribe = unsubscribeUrl(input.to, input.letterId);
  const template = input.template ?? (await templateForLetter(input.letterId));
  const webUrl = editionWebUrl(input.to, input.letterId, input.edition.id);
  const { html, text } = await renderEditionBundle({
    letter: input.letter,
    edition: input.edition,
    format: input.format,
    logoUrl: logo.src,
    siteUrl,
    unsubscribe,
    ...(webUrl ? { webUrl } : {}),
    ...(input.name ? { name: input.name } : {}),
    ...(template ? { template } : {}),
  });
  return sendViaBrevoDetailed(
    input.to,
    input.name,
    `${input.letter.name} — ${input.edition.editionDate}`,
    html,
    logo.attachment,
    {
      tags: [`delivery:${input.deliveryId}`, `letter:${input.letterId}`],
      text,
      headers: {
        "List-Unsubscribe": `<${unsubscribe}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        "X-Delivery-Id": input.deliveryId,
      },
    },
  );
}
