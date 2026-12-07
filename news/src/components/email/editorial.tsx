// The eight premium editorial formats — newspaper, magazine and briefing
// layouts inspired by professional print design. Same rules as ./formats:
// table layouts, inline CSS, 600px max, no scripts, every block optional.
// Custom mastheads and per-format palettes ride on the shared EmailShell,
// so the branding footer, unsubscribe and web-edition links stay identical.

import type { EditionContent, EditionStory } from "@/lib/editionContent";
import { normalizeFormatId } from "@/lib/newsletterFormats";
import {
  Cta,
  EmailShell,
  ImageFallback,
  Kicker,
  MarketSnapshot,
  StoryImage,
  T,
} from "./shared";

type P = { c: EditionContent; logoSrc?: string; unsubscribeUrl?: string; webUrl?: string };

const trim = (text: string, max: number): string => {
  const words = text.trim().split(/\s+/);
  return words.length > max ? `${words.slice(0, max).join(" ")}…` : text;
};

const body = (color: string, size = 15): React.CSSProperties => ({
  fontFamily: T.sans,
  fontSize: size,
  lineHeight: 1.6,
  color,
});

const head = (color: string): React.CSSProperties => ({
  fontFamily: T.serif,
  color,
  margin: 0,
});

function title(story: EditionStory, size: number, color: string, italic = false): React.ReactNode {
  return (
    <a
      href={story.url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ ...head(color), fontSize: size, fontWeight: 700, fontStyle: italic ? "italic" : "normal", lineHeight: 1.22, textDecoration: "none", display: "block" }}
    >
      {story.title}
    </a>
  );
}

function byline(story: EditionStory, color: string): React.ReactNode {
  const parts = [
    story.author ? `By ${story.author}` : undefined,
    story.tag,
    `${story.readMinutes} min read`,
  ].filter(Boolean);
  return (
    <p style={{ margin: "6px 0 0", fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.4px", textTransform: "uppercase", color }}>
      {parts.join("  ·  ")}
    </p>
  );
}

function captionCredit(story: EditionStory, color: string): React.ReactNode {
  if (!story.caption && !story.imageCredit) return null;
  return (
    <p style={{ margin: "5px 0 0", fontFamily: T.sans, fontSize: 10, lineHeight: 1.4, color }}>
      {story.caption}
      {story.caption && story.imageCredit ? " · " : ""}
      {story.imageCredit ? `Photograph: ${story.imageCredit}` : ""}
    </p>
  );
}

function linkStyle(color: string): React.CSSProperties {
  return { fontFamily: T.sans, fontSize: 12, fontWeight: 700, letterSpacing: "0.6px", color, textDecoration: "none" };
}

function readMore(story: EditionStory, color: string): React.ReactNode {
  return (
    <a href={story.url} target="_blank" rel="noopener noreferrer" style={linkStyle(color)}>
      Read the full story →
    </a>
  );
}

function metaRow(cells: [string, "left" | "right" | "center"][], color: string): React.ReactNode {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          {cells.map(([text, align], i) => (
            <td
              key={i}
              align={align}
              style={{ fontFamily: T.sans, fontSize: 9, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color, padding: "7px 0" }}
            >
              {text}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

// A story card cell with an optional small image — used by the two-column
// arrangements. `side` controls which side the thumbnail sits on.
function sideCard(
  story: EditionStory,
  opts: { ink: string; soft: string; mute: string; accent: string; thumb?: number },
): React.ReactNode {
  const thumb = opts.thumb ?? 96;
  const textCell = (
    <td style={{ verticalAlign: "top" }}>
      <Kicker color={opts.accent}>{story.tag}</Kicker>
      <div style={{ margin: "3px 0" }}>{title(story, 15, opts.ink)}</div>
      <p style={{ ...body(opts.soft, 13), margin: "0 0 5px" }}>{trim(story.summary, 22)}</p>
      {readMore(story, opts.accent)}
    </td>
  );
  const imgCell = (
    <td style={{ width: thumb, verticalAlign: "top" }}>
      {story.image ? <StoryImage story={story} width={thumb} /> : <ImageFallback story={story} height={72} />}
    </td>
  );
  const spacer = <td style={{ width: 12, fontSize: 0 }}>&nbsp;</td>;
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          {imgCell}
          {spacer}
          {textCell}
        </tr>
      </tbody>
    </table>
  );
}

// ── 1. CLASSIC_NEWSPAPER — broadsheet front page ────────────────────────────

const NP = { bg: "#f7f2e3", ink: "#1a1610", soft: "#453f32", mute: "#7d7462", accent: "#a31e2b", rule: "#1a1610" };

function NewspaperMasthead({ c }: { c: EditionContent }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          <td align="center" style={{ padding: "20px 24px 0" }}>
            <span style={{ fontFamily: T.sans, fontSize: 9, fontWeight: 700, letterSpacing: "2px", textTransform: "uppercase", color: NP.mute }}>
              {c.volNumber ?? "GMI EDITION"}
            </span>
          </td>
        </tr>
        <tr>
          <td align="center" style={{ padding: "4px 20px 8px" }}>
            <span style={{ fontFamily: T.serif, fontSize: 38, fontWeight: 700, letterSpacing: "0.5px", color: NP.ink }}>
              {c.letterName}
            </span>
          </td>
        </tr>
        <tr>
          <td style={{ padding: "0 24px" }}>
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
              <tbody>
                <tr>
                  <td style={{ borderTop: `1px solid ${NP.rule}`, borderBottom: `3px double ${NP.rule}`, padding: "3px 0" }}>
                    {metaRow(
                      [
                        [c.editionDate, "left"],
                        ["The day's essential reading", "center"],
                        ["Reported with care", "right"],
                      ],
                      NP.mute,
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function ClassicNewspaper({ c, logoSrc, unsubscribeUrl, webUrl }: P) {
  const [lead, ...rest] = c.stories;
  const twoCol = rest.slice(0, 2);
  const secondary = rest.slice(2, 5);
  const brief = rest.slice(5);
  return (
    <EmailShell
      c={c}
      logoSrc={logoSrc}
      unsubscribeUrl={unsubscribeUrl}
      webUrl={webUrl}
      colors={{ bg: NP.bg, ink: NP.ink, rule: NP.rule, link: NP.accent }}
      masthead={<NewspaperMasthead c={c} />}
    >
      {lead && (
        <div>
          {lead.image ? (
            <StoryImage story={lead} width={552} caption credit />
          ) : (
            <ImageFallback story={lead} height={240} />
          )}
          <div style={{ marginTop: 12, textAlign: "center" }}>
            <Kicker color={NP.accent}>{lead.tag}</Kicker>
            <div style={{ margin: "6px 0" }}>{title(lead, 30, NP.ink)}</div>
            {byline(lead, NP.mute)}
            <p style={{ ...body(NP.soft, 15), margin: "10px 0 10px" }}>{trim(lead.summary, 60)}</p>
          </div>
          {readMore(lead, NP.accent)}
        </div>
      )}
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "18px 0 4px" }}>
        <tbody>
          <tr>
            <td style={{ borderTop: `1px solid ${NP.rule}`, borderBottom: `3px double ${NP.rule}`, fontSize: 0, lineHeight: 0 }}>
              &nbsp;
            </td>
          </tr>
        </tbody>
      </table>
      {twoCol.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
          <tbody>
            <tr>
              <td className="em-col" style={{ verticalAlign: "top", paddingRight: twoCol[1] ? 12 : 0 }}>
                {sideCard(twoCol[0], { ink: NP.ink, soft: NP.soft, mute: NP.mute, accent: NP.accent })}
              </td>
              {twoCol[1] && (
                <td className="em-col" style={{ verticalAlign: "top", paddingLeft: 12, borderLeft: `1px solid ${NP.rule}` }}>
                  {sideCard(twoCol[1], { ink: NP.ink, soft: NP.soft, mute: NP.mute, accent: NP.accent })}
                </td>
              )}
            </tr>
          </tbody>
        </table>
      ) : null}
      {c.extras.quote ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "20px 0" }}>
          <tbody>
            <tr>
              <td align="center" style={{ borderTop: `1px solid ${NP.rule}`, borderBottom: `1px solid ${NP.rule}`, padding: "18px 26px" }}>
                <p style={{ ...head(NP.ink), fontSize: 19, fontStyle: "italic", lineHeight: 1.45 }}>
                  &ldquo;{c.extras.quote.text}&rdquo;
                </p>
                {c.extras.quote.attribution ? (
                  <p style={{ margin: "8px 0 0", fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.6px", textTransform: "uppercase", color: NP.accent }}>
                    — {c.extras.quote.attribution}
                  </p>
                ) : null}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {secondary.map((story) => (
        <table key={story.slug} role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
          <tbody>
            <tr>
              <td style={{ padding: "14px 0", borderTop: `1px solid #d9d1b9` }}>
                {sideCard(story, { ink: NP.ink, soft: NP.soft, mute: NP.mute, accent: NP.accent, thumb: 120 })}
              </td>
            </tr>
          </tbody>
        </table>
      ))}
      {brief.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ marginTop: 16 }}>
          <tbody>
            <tr>
              <td style={{ borderTop: `3px double ${NP.rule}`, padding: "10px 0 0" }}>
                <Kicker color={NP.mute}>In brief</Kicker>
                {brief.map((story) => (
                  <p key={story.slug} style={{ margin: "7px 0", fontFamily: T.sans, fontSize: 13, lineHeight: 1.5 }}>
                    <a href={story.url} target="_blank" rel="noopener noreferrer" style={{ color: NP.ink, fontWeight: 700, textDecoration: "none" }}>
                      {story.title}
                    </a>
                    <span style={{ color: NP.mute, fontSize: 11 }}>{"  ·  "}{story.tag}</span>
                  </p>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      <Cta href={c.siteUrl} label="Read the full paper" />
    </EmailShell>
  );
}

// ── 2. EDITORIAL_MAGAZINE — bold contemporary magazine ──────────────────────

const MG = { bg: "#ffffff", ink: "#161319", soft: "#4a4550", mute: "#8b8494", accent: "#c8102e", panelInk: "#ffffff", panelSoft: "#f3d9de" };

function MagazineMasthead({ c }: { c: EditionContent }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          <td style={{ padding: "18px 24px 0" }}>
            {metaRow(
              [
                ["Good Morning Indian", "left"],
                [c.volNumber ?? "GMI EDITION", "center"],
                [c.editionDate, "right"],
              ],
              MG.mute,
            )}
          </td>
        </tr>
        <tr>
          <td style={{ padding: "2px 24px 14px" }}>
            <span style={{ fontFamily: T.serif, fontSize: 46, fontWeight: 900, letterSpacing: "-1px", lineHeight: 0.95, color: MG.ink }}>
              {c.letterName}
            </span>
          </td>
        </tr>
        <tr>
          <td align="center" style={{ background: MG.accent, padding: "9px 16px" }}>
            <span style={{ fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "2.2px", textTransform: "uppercase", color: "#ffffff" }}>
              The editorial edition · {c.editionDate}
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function EditorialMagazine({ c, logoSrc, unsubscribeUrl, webUrl }: P) {
  const [lead, ...rest] = c.stories;
  const feature = rest[0];
  const alternating = rest.slice(1, 4);
  const quick = rest.slice(4);
  return (
    <EmailShell
      c={c}
      logoSrc={logoSrc}
      unsubscribeUrl={unsubscribeUrl}
      webUrl={webUrl}
      colors={{ bg: MG.bg, ink: MG.ink, rule: MG.accent, link: MG.accent }}
      masthead={<MagazineMasthead c={c} />}
    >
      {lead && (
        <div>
          <Kicker color={MG.accent}>Cover story · {lead.tag}</Kicker>
          <div style={{ margin: "6px 0 10px" }}>{title(lead, 30, MG.ink)}</div>
          {lead.image ? <StoryImage story={lead} width={552} /> : <ImageFallback story={lead} height={240} />}
          <p style={{ ...body(MG.soft, 15), margin: "10px 0 8px" }}>{trim(lead.summary, 55)}</p>
          {readMore(lead, MG.accent)}
        </div>
      )}
      {feature ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "22px 0" }}>
          <tbody>
            <tr>
              <td style={{ background: MG.accent, padding: "20px 22px" }}>
                <p style={{ margin: 0, fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.8px", textTransform: "uppercase", color: "#f6c8cf" }}>
                  Featured · {feature.tag}
                </p>
                <a
                  href={feature.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontFamily: T.serif, fontSize: 23, fontWeight: 700, lineHeight: 1.2, color: MG.panelInk, display: "block", margin: "6px 0 8px", textDecoration: "none" }}
                >
                  {feature.title}
                </a>
                <p style={{ ...body(MG.panelSoft, 14), margin: "0 0 10px" }}>{trim(feature.summary, 40)}</p>
                <a href={feature.url} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle("#ffffff"), borderBottom: "1px solid #ffffff" }}>
                  Continue reading →
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {alternating.map((story, i) => {
        const img = (
          <td className="em-col" style={{ width: "46%", verticalAlign: "top" }}>
            {story.image ? <StoryImage story={story} width={250} /> : <ImageFallback story={story} height={170} />}
          </td>
        );
        const txt = (
          <td className="em-col" style={{ verticalAlign: "top", padding: i % 2 ? "0 14px 0 0" : "0 0 0 14px" }}>
            <Kicker color={MG.accent}>{story.tag}</Kicker>
            <div style={{ margin: "4px 0" }}>{title(story, 18, MG.ink)}</div>
            <p style={{ ...body(MG.soft, 13), margin: "0 0 6px" }}>{trim(story.summary, 28)}</p>
            {readMore(story, MG.accent)}
          </td>
        );
        return (
          <table key={story.slug} role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "14px 0" }}>
            <tbody>
              <tr>{i % 2 ? [txt, img] : [img, txt]}</tr>
            </tbody>
          </table>
        );
      })}
      {quick.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ marginTop: 18 }}>
          <tbody>
            <tr>
              <td style={{ borderTop: `2px solid ${MG.ink}`, padding: "10px 0 0" }}>
                <Kicker color={MG.mute}>Also in this issue</Kicker>
                {quick.map((story) => (
                  <p key={story.slug} style={{ margin: "7px 0", fontFamily: T.sans, fontSize: 13, lineHeight: 1.5 }}>
                    <a href={story.url} target="_blank" rel="noopener noreferrer" style={{ color: MG.accent, fontWeight: 700, textDecoration: "none" }}>
                      {story.title}
                    </a>
                  </p>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      <Cta href={c.siteUrl} label="Open the magazine" />
    </EmailShell>
  );
}

// ── 3. EXECUTIVE_EDITION — sophisticated business publication ───────────────

const EX = { bg: "#f4f7fb", ink: "#10233c", soft: "#41506a", mute: "#7f8ea3", accent: "#2f5a8a", navy: "#12233f", navyMute: "#93a9c4", panel: "#e8eef6" };

function ExecutiveMasthead({ c }: { c: EditionContent }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          <td align="center" style={{ background: EX.navy, padding: "24px 24px 18px" }}>
            <span style={{ fontFamily: T.sans, fontSize: 9, fontWeight: 700, letterSpacing: "2.4px", textTransform: "uppercase", color: EX.navyMute }}>
              Good Morning Indian
            </span>
            <div style={{ fontFamily: T.serif, fontSize: 32, fontWeight: 700, letterSpacing: "0.4px", color: "#ffffff", marginTop: 6 }}>
              {c.letterName}
            </div>
          </td>
        </tr>
        <tr>
          <td style={{ background: EX.navy, borderTop: "1px solid #26405f", padding: "0 24px 14px" }}>
            {metaRow(
              [
                [c.volNumber ?? "GMI EDITION", "left"],
                [c.editionDate, "center"],
                ["Executive briefing", "right"],
              ],
              EX.navyMute,
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function ExecutiveEdition({ c, logoSrc, unsubscribeUrl, webUrl }: P) {
  const [lead, ...rest] = c.stories;
  const { extras } = c;
  const spotlight = rest[0];
  const cols = rest.slice(1, 3);
  const takeaways = rest.filter((s) => s.whyItMatters).slice(0, 3);
  return (
    <EmailShell
      c={c}
      logoSrc={logoSrc}
      unsubscribeUrl={unsubscribeUrl}
      webUrl={webUrl}
      colors={{ bg: EX.bg, ink: EX.ink, rule: EX.navy, link: EX.accent }}
      masthead={<ExecutiveMasthead c={c} />}
    >
      {lead && (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ marginBottom: 18 }}>
          <tbody>
            <tr>
              <td style={{ background: "#ffffff", borderLeft: `3px solid ${EX.navy}`, padding: "14px 16px" }}>
                <Kicker color={EX.accent}>Executive summary</Kicker>
                <p style={{ ...body(EX.soft, 14), margin: "6px 0 0" }}>
                  Good morning{extras.greetingName ? `, ${extras.greetingName}` : ""} — {trim(lead.summary, 45)}
                </p>
              </td>
            </tr>
          </tbody>
        </table>
      )}
      {lead && (
        <div>
          <Kicker color={EX.accent}>{lead.tag} · Lead story</Kicker>
          <div style={{ margin: "5px 0" }}>{title(lead, 25, EX.ink)}</div>
          {byline(lead, EX.mute)}
          <p style={{ ...body(EX.soft), margin: "10px 0 10px" }}>{lead.summary}</p>
          {lead.image ? <StoryImage story={lead} width={552} caption credit /> : null}
          {lead.lead ? <p style={{ ...body(EX.soft, 14), margin: "12px 0 0" }}>{trim(lead.lead, 80)}</p> : null}
          <div style={{ marginTop: 8 }}>{readMore(lead, EX.accent)}</div>
        </div>
      )}
      {spotlight ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "18px 0" }}>
          <tbody>
            <tr>
              <td style={{ background: EX.panel, borderLeft: `3px solid ${EX.accent}`, padding: "14px 16px" }}>
                <Kicker color={EX.accent}>Industry spotlight · {spotlight.tag}</Kicker>
                <div style={{ margin: "4px 0" }}>{title(spotlight, 17, EX.ink)}</div>
                <p style={{ ...body(EX.soft, 13), margin: "0 0 6px" }}>{trim(spotlight.summary, 32)}</p>
                {readMore(spotlight, EX.accent)}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {extras.markets?.length ? (
        <MarketSnapshot rows={extras.markets} source={extras.marketsSource} asOf={extras.marketsAsOf} />
      ) : null}
      {cols.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
          <tbody>
            <tr>
              {cols.map((story, i) => (
                <td key={story.slug} className="em-col" style={{ verticalAlign: "top", padding: i % 2 ? "0 0 0 10px" : "0 10px 0 0" }}>
                  <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
                    <tbody>
                      <tr>
                        <td style={{ background: "#ffffff", border: "1px solid #dde4ee", padding: "12px 14px" }}>
                          <Kicker color={EX.accent}>{story.tag}</Kicker>
                          <div style={{ margin: "4px 0" }}>{title(story, 15, EX.ink)}</div>
                          <p style={{ ...body(EX.soft, 13), margin: "0 0 6px" }}>{trim(story.summary, 26)}</p>
                          {readMore(story, EX.accent)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      ) : null}
      {lead?.whyItMatters || takeaways.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "18px 0 4px" }}>
          <tbody>
            <tr>
              <td style={{ borderTop: `2px solid ${EX.navy}`, padding: "12px 2px 0" }}>
                <Kicker color={EX.accent}>Key business takeaways</Kicker>
                {[lead, ...takeaways].filter((s): s is EditionStory => Boolean(s?.whyItMatters)).slice(0, 4).map((story) => (
                  <p key={story.slug} style={{ ...body(EX.soft, 13), margin: "8px 0", paddingLeft: 14, borderLeft: `2px solid ${EX.navyMute}` }}>
                    {trim(story.whyItMatters ?? "", 30)}
                  </p>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      <Cta href={c.siteUrl} label="Read the executive edition" />
    </EmailShell>
  );
}

// ── 4. IMMERSIVE_EDITION — cinematic photography-led ────────────────────────

const IM = { bg: "#1c2420", panel: "#232f29", ink: "#eef2ec", soft: "#b9c6ba", mute: "#7f9384", accent: "#8fbf9f", rule: "#33513f" };

function ImmersiveMasthead({ c, lead }: { c: EditionContent; lead?: EditionStory }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          <td style={{ padding: "16px 24px 12px" }}>
            {metaRow(
              [
                [c.letterName, "left"],
                [c.editionDate, "center"],
                [c.volNumber ?? "GMI EDITION", "right"],
              ],
              IM.accent,
            )}
          </td>
        </tr>
        {lead?.image ? (
          <tr>
            <td>
              <a href={lead.url} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={lead.image} alt={lead.title} width={600} style={{ display: "block", width: "100%", maxWidth: "100%", height: "auto", border: 0 }} />
              </a>
            </td>
          </tr>
        ) : null}
      </tbody>
    </table>
  );
}

function ImmersiveEdition({ c, logoSrc, unsubscribeUrl, webUrl }: P) {
  const [lead, ...rest] = c.stories;
  const features = rest.filter((s) => s.image).slice(0, 3);
  const supporting = rest.filter((s) => !features.includes(s));
  return (
    <EmailShell
      c={c}
      logoSrc={logoSrc}
      unsubscribeUrl={unsubscribeUrl}
      webUrl={webUrl}
      dark
      colors={{ bg: IM.bg, ink: IM.ink, rule: IM.rule, link: IM.accent, foot: IM.soft }}
      masthead={<ImmersiveMasthead c={c} lead={lead} />}
    >
      {lead && (
        <div style={{ marginBottom: 24 }}>
          <p style={{ margin: "0 0 6px", fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.8px", textTransform: "uppercase", color: IM.accent }}>
            {lead.tag} · The cover photograph
          </p>
          {title(lead, 30, IM.ink)}
          <p style={{ ...body(IM.soft, 15), margin: "10px 0 6px" }}>{trim(lead.summary, 45)}</p>
          {captionCredit(lead, IM.mute)}
          <div style={{ marginTop: 8 }}>{readMore(lead, IM.accent)}</div>
        </div>
      )}
      {features.map((story) => (
        <table key={story.slug} role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 22px" }}>
          <tbody>
            <tr>
              <td style={{ background: IM.panel, padding: "0 0 14px" }}>
                <StoryImage story={story} width={552} />
                <div style={{ padding: "12px 16px 0" }}>
                  <p style={{ margin: "0 0 5px", fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.8px", textTransform: "uppercase", color: IM.accent }}>
                    {story.tag}
                  </p>
                  {title(story, 20, IM.ink)}
                  <p style={{ ...body(IM.soft, 13), margin: "7px 0 4px" }}>{trim(story.summary, 30)}</p>
                  {captionCredit(story, IM.mute)}
                  <div style={{ marginTop: 7 }}>{readMore(story, IM.accent)}</div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      ))}
      {supporting.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
          <tbody>
            <tr>
              <td style={{ borderTop: `1px solid ${IM.rule}`, padding: "12px 0 0" }}>
                <p style={{ margin: "0 0 8px", fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.8px", textTransform: "uppercase", color: IM.accent }}>
                  Also in this edition
                </p>
                {supporting.map((story) => (
                  <p key={story.slug} style={{ margin: "8px 0" }}>
                    <a href={story.url} target="_blank" rel="noopener noreferrer" style={{ fontFamily: T.serif, fontSize: 15, fontWeight: 700, color: IM.ink, textDecoration: "none" }}>
                      {story.title}
                    </a>
                    <span style={{ fontFamily: T.sans, fontSize: 11, color: IM.mute }}>{"  ·  "}{story.tag} · {story.readMinutes} min</span>
                  </p>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      <Cta href={c.siteUrl} label="See the full story" dark />
    </EmailShell>
  );
}

// ── 5. MINIMALIST_EDITION — clean modern editorial ──────────────────────────

const MN = { bg: "#ffffff", ink: "#111111", soft: "#3d3d3d", mute: "#8a8a8a", line: "#e4e4e4" };

function MinimalMasthead({ c }: { c: EditionContent }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          <td align="center" style={{ padding: "26px 24px 4px" }}>
            <span style={{ fontFamily: T.serif, fontSize: 44, fontWeight: 900, letterSpacing: "-1.5px", color: MN.ink }}>
              {c.letterName}
            </span>
          </td>
        </tr>
        <tr>
          <td align="center" style={{ padding: "0 24px 16px" }}>
            <span style={{ fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "2px", textTransform: "uppercase", color: MN.mute }}>
              {c.editionDate}{c.volNumber ? ` · ${c.volNumber}` : ""}
            </span>
          </td>
        </tr>
        <tr>
          <td style={{ padding: "0 24px", borderBottom: `1px solid ${MN.ink}`, fontSize: 0, lineHeight: 0 }}>&nbsp;</td>
        </tr>
      </tbody>
    </table>
  );
}

function MinimalistEdition({ c, logoSrc, unsubscribeUrl, webUrl }: P) {
  return (
    <EmailShell
      c={c}
      logoSrc={logoSrc}
      unsubscribeUrl={unsubscribeUrl}
      webUrl={webUrl}
      colors={{ bg: MN.bg, ink: MN.ink, rule: MN.ink, link: MN.ink }}
      masthead={<MinimalMasthead c={c} />}
    >
      <p style={{ ...body(MN.soft, 15), margin: "0 0 22px" }}>
        {c.stories.length} stories — nothing else.
      </p>
      {c.stories.map((story, i) => {
        const img = (
          <td className="em-col" style={{ width: "45%", verticalAlign: "top" }}>
            {story.image ? <StoryImage story={story} width={248} /> : <ImageFallback story={story} height={160} />}
          </td>
        );
        const txt = (
          <td className="em-col" style={{ verticalAlign: "top", padding: i % 2 ? "0 18px 0 0" : "0 0 0 18px" }}>
            <span style={{ fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.6px", textTransform: "uppercase", color: MN.mute }}>
              {String(i + 1).padStart(2, "0")} · {story.tag}
            </span>
            <div style={{ margin: "5px 0" }}>{title(story, 19, MN.ink)}</div>
            <p style={{ ...body(MN.soft, 13), margin: "0 0 6px" }}>{trim(story.summary, 24)}</p>
            <span style={{ fontFamily: T.sans, fontSize: 11, color: MN.mute }}>{story.readMinutes} min read · </span>
            <a href={story.url} target="_blank" rel="noopener noreferrer" style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 700, color: MN.ink, borderBottom: `1px solid ${MN.ink}`, textDecoration: "none" }}>
              Read
            </a>
          </td>
        );
        return (
          <table key={story.slug} role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 26px", borderTop: i ? `1px solid ${MN.line}` : "none" }}>
            <tbody>
              <tr>
                <td colSpan={2} style={{ height: i ? 24 : 0, fontSize: 0, lineHeight: 0 }}>&nbsp;</td>
              </tr>
              <tr>{i % 2 ? [txt, img] : [img, txt]}</tr>
            </tbody>
          </table>
        );
      })}
      <Cta href={c.siteUrl} label="Continue reading" />
    </EmailShell>
  );
}

// ── 6. INSIGHT_EDITION — analysis-focused briefing ──────────────────────────

const IN = { bg: "#f3f6f1", ink: "#16352b", soft: "#3f574c", mute: "#7b8f83", accent: "#1e6a4e", panel: "#e1efe6", rule: "#1e4b3b" };

function InsightMasthead({ c }: { c: EditionContent }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          <td align="center" style={{ padding: "22px 24px 0" }}>
            <span style={{ fontFamily: T.serif, fontSize: 32, fontWeight: 700, letterSpacing: "0.4px", color: IN.ink }}>
              {c.letterName}
            </span>
            <div style={{ fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "2.2px", textTransform: "uppercase", color: IN.accent, marginTop: 4 }}>
              Analysis &amp; context
            </div>
          </td>
        </tr>
        <tr>
          <td style={{ padding: "10px 24px 0" }}>
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
              <tbody>
                <tr>
                  <td style={{ borderTop: `2px solid ${IN.rule}`, borderBottom: `1px solid ${IN.rule}` }}>
                    {metaRow(
                      [
                        [c.editionDate, "left"],
                        [c.volNumber ?? "GMI EDITION", "center"],
                        ["The why behind the news", "right"],
                      ],
                      IN.mute,
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function InsightEdition({ c, logoSrc, unsubscribeUrl, webUrl }: P) {
  const [lead, ...rest] = c.stories;
  const { extras } = c;
  const takeaways = [lead, ...rest].filter((s): s is EditionStory => Boolean(s?.whyItMatters)).slice(0, 4);
  return (
    <EmailShell
      c={c}
      logoSrc={logoSrc}
      unsubscribeUrl={unsubscribeUrl}
      webUrl={webUrl}
      colors={{ bg: IN.bg, ink: IN.ink, rule: IN.rule, link: IN.accent }}
      masthead={<InsightMasthead c={c} />}
    >
      {lead && (
        <div style={{ marginBottom: 18 }}>
          {lead.image ? <StoryImage story={lead} width={552} caption credit /> : <ImageFallback story={lead} height={230} />}
          <div style={{ marginTop: 10 }}>
            <Kicker color={IN.accent}>{lead.tag}</Kicker>
            <div style={{ margin: "5px 0" }}>{title(lead, 26, IN.ink)}</div>
            <p style={{ ...body(IN.soft, 15), margin: "0 0 8px" }}>{lead.summary}</p>
            {readMore(lead, IN.accent)}
          </div>
        </div>
      )}
      {lead?.whyItMatters ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 16px" }}>
          <tbody>
            <tr>
              <td style={{ background: IN.panel, borderLeft: `3px solid ${IN.accent}`, padding: "14px 16px" }}>
                <Kicker color={IN.accent}>Why it matters</Kicker>
                <p style={{ ...body(IN.ink, 14), margin: "6px 0 0" }}>{lead.whyItMatters}</p>
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {takeaways.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 16px" }}>
          <tbody>
            <tr>
              <td style={{ background: IN.panel, padding: "14px 16px" }}>
                <Kicker color={IN.accent}>Key takeaways</Kicker>
                {takeaways.map((story) => (
                  <p key={story.slug} style={{ ...body(IN.soft, 13), margin: "8px 0", paddingLeft: 14, borderLeft: `2px solid ${IN.accent}` }}>
                    <strong style={{ color: IN.ink }}>{story.tag}:</strong> {trim(story.whyItMatters ?? "", 28)}
                  </p>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {extras.markets?.length ? (
        <MarketSnapshot rows={extras.markets} source={extras.marketsSource} asOf={extras.marketsAsOf} />
      ) : null}
      {extras.quote ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "4px 0 16px" }}>
          <tbody>
            <tr>
              <td align="center" style={{ padding: "6px 20px" }}>
                <p style={{ ...head(IN.accent), fontSize: 18, fontStyle: "italic", lineHeight: 1.5 }}>
                  &ldquo;{extras.quote.text}&rdquo;
                </p>
                {extras.quote.attribution ? (
                  <p style={{ margin: "6px 0 0", fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.6px", textTransform: "uppercase", color: IN.mute }}>
                    — {extras.quote.attribution}
                  </p>
                ) : null}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {rest.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
          <tbody>
            <tr>
              <td style={{ borderTop: `2px solid ${IN.rule}`, padding: "12px 0 0" }}>
                <Kicker color={IN.mute}>Related reporting</Kicker>
                {rest.map((story) => (
                  <table key={story.slug} role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
                    <tbody>
                      <tr>
                        <td style={{ padding: "9px 0", borderBottom: `1px solid ${IN.panel}` }}>
                          <div style={{ margin: "1px 0" }}>{title(story, 15, IN.ink)}</div>
                          <p style={{ ...body(IN.soft, 13), margin: "3px 0 4px" }}>{trim(story.summary, 24)}</p>
                          {readMore(story, IN.accent)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      <Cta href={c.siteUrl} label="Read the analysis" />
    </EmailShell>
  );
}

// ── 7. SPOTLIGHT_EDITION — human-interest magazine ──────────────────────────

const SP = { bg: "#faf4ea", ink: "#33261a", soft: "#5d4d3c", mute: "#97887a", brown: "#7a4f2c", blue: "#557a94", line: "#e6d9c5" };

function SpotlightMasthead({ c }: { c: EditionContent }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          <td align="center" style={{ padding: "22px 24px 6px" }}>
            <span style={{ fontFamily: T.serif, fontSize: 34, fontWeight: 700, letterSpacing: "0.6px", color: SP.ink }}>
              {c.letterName}
            </span>
          </td>
        </tr>
        <tr>
          <td align="center" style={{ padding: "0 24px 10px" }}>
            <span style={{ fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "2px", textTransform: "uppercase", color: SP.brown }}>
              {c.editionDate}{c.volNumber ? ` · ${c.volNumber}` : ""}
            </span>
          </td>
        </tr>
        <tr>
          <td style={{ padding: "0 24px" }}>
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
              <tbody>
                <tr>
                  <td style={{ borderTop: `1px solid ${SP.brown}`, borderBottom: `3px double ${SP.brown}`, fontSize: 0, lineHeight: 0, height: 4 }}>
                    &nbsp;
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function SpotlightEdition({ c, logoSrc, unsubscribeUrl, webUrl }: P) {
  const [lead, ...rest] = c.stories;
  const community = rest.slice(0, 3);
  const supporting = rest.slice(3);
  return (
    <EmailShell
      c={c}
      logoSrc={logoSrc}
      unsubscribeUrl={unsubscribeUrl}
      webUrl={webUrl}
      colors={{ bg: SP.bg, ink: SP.ink, rule: SP.brown, link: SP.brown }}
      masthead={<SpotlightMasthead c={c} />}
    >
      {lead && (
        <div style={{ marginBottom: 20 }}>
          {lead.image ? <StoryImage story={lead} width={552} caption credit /> : <ImageFallback story={lead} height={240} />}
          <div style={{ marginTop: 12 }}>
            <Kicker color={SP.brown}>{lead.tag} · Featured</Kicker>
            <div style={{ margin: "6px 0" }}>{title(lead, 27, SP.ink, true)}</div>
            {byline(lead, SP.mute)}
            <p style={{ ...body(SP.soft, 15), margin: "10px 0 8px" }}>{trim(lead.summary, 55)}</p>
            {readMore(lead, SP.brown)}
          </div>
        </div>
      )}
      {c.extras.quote ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 20px" }}>
          <tbody>
            <tr>
              <td style={{ borderLeft: `3px solid ${SP.brown}`, background: "#f3e9d6", padding: "14px 18px" }}>
                <p style={{ ...head(SP.ink), fontSize: 18, fontStyle: "italic", lineHeight: 1.5 }}>
                  <span style={{ color: SP.brown, fontSize: 26, lineHeight: 1 }}>&ldquo;</span>
                  {c.extras.quote.text}
                </p>
                {c.extras.quote.attribution ? (
                  <p style={{ margin: "8px 0 0", fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.6px", textTransform: "uppercase", color: SP.blue }}>
                    — {c.extras.quote.attribution}
                  </p>
                ) : null}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {community.length ? (
        <>
          <Kicker color={SP.blue}>In the community</Kicker>
          {community.map((story) => (
            <table key={story.slug} role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
              <tbody>
                <tr>
                  <td style={{ padding: "12px 0", borderBottom: `1px solid ${SP.line}` }}>
                    {sideCard(story, { ink: SP.ink, soft: SP.soft, mute: SP.mute, accent: SP.brown, thumb: 110 })}
                  </td>
                </tr>
              </tbody>
            </table>
          ))}
        </>
      ) : null}
      {supporting.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ marginTop: 14 }}>
          <tbody>
            <tr>
              <td style={{ borderTop: `1px solid ${SP.brown}`, padding: "10px 0 0" }}>
                <Kicker color={SP.mute}>Also this week</Kicker>
                {supporting.map((story) => (
                  <p key={story.slug} style={{ margin: "7px 0", fontFamily: T.sans, fontSize: 13, lineHeight: 1.5 }}>
                    <a href={story.url} target="_blank" rel="noopener noreferrer" style={{ color: SP.ink, fontWeight: 700, textDecoration: "none" }}>
                      {story.title}
                    </a>
                    <span style={{ color: SP.mute, fontSize: 11 }}>{"  ·  "}{story.tag}</span>
                  </p>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      <Cta href={c.siteUrl} label="Read the stories" />
    </EmailShell>
  );
}

// ── 8. MODERN_BRIEF — scannable visual brief ────────────────────────────────

const MB = { bg: "#ffffff", ink: "#131313", soft: "#44403a", mute: "#8a857a", mustard: "#d9a62e", mustardDark: "#9a7414", panel: "#f7df9e" };

function ModernMasthead({ c }: { c: EditionContent }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
      <tbody>
        <tr>
          <td style={{ padding: "18px 24px 4px" }}>
            <span style={{ fontFamily: T.sans, fontSize: 36, fontWeight: 900, letterSpacing: "-1px", color: MB.ink }}>
              {c.letterName}
            </span>
          </td>
        </tr>
        <tr>
          <td style={{ padding: "0 24px 10px" }}>
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
              <tbody>
                <tr>
                  <td width="64" style={{ background: MB.mustard, height: 6, fontSize: 0, lineHeight: 0 }}>&nbsp;</td>
                  <td style={{ fontSize: 0, lineHeight: 0 }}>&nbsp;</td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
        <tr>
          <td style={{ padding: "0 24px" }}>
            {metaRow(
              [
                [c.editionDate, "left"],
                [c.volNumber ?? "GMI EDITION", "center"],
                ["The quick version", "right"],
              ],
              MB.mute,
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function ModernBrief({ c, logoSrc, unsubscribeUrl, webUrl }: P) {
  const [lead, ...rest] = c.stories;
  const { extras } = c;
  const numbered = rest.slice(0, 3);
  const panel = rest[3];
  const alternating = rest.slice(4);
  return (
    <EmailShell
      c={c}
      logoSrc={logoSrc}
      unsubscribeUrl={unsubscribeUrl}
      webUrl={webUrl}
      colors={{ bg: MB.bg, ink: MB.ink, rule: MB.ink, link: MB.mustardDark }}
      masthead={<ModernMasthead c={c} />}
    >
      {lead && (
        <div style={{ marginBottom: 18 }}>
          {lead.image ? <StoryImage story={lead} width={552} /> : <ImageFallback story={lead} height={220} />}
          <div style={{ marginTop: 10 }}>
            <Kicker color={MB.mustardDark}>{lead.tag} · Top story</Kicker>
            <a
              href={lead.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontFamily: T.sans, fontSize: 26, fontWeight: 800, lineHeight: 1.15, color: MB.ink, display: "block", margin: "5px 0 8px", textDecoration: "none" }}
            >
              {lead.title}
            </a>
            <p style={{ ...body(MB.soft, 14), margin: "0 0 8px" }}>{trim(lead.summary, 45)}</p>
            {readMore(lead, MB.mustardDark)}
          </div>
        </div>
      )}
      {numbered.length ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 16px" }}>
          <tbody>
            <tr>
              <td style={{ borderTop: `3px solid ${MB.ink}`, padding: "10px 0 0" }}>
                <p style={{ margin: "0 0 6px", fontFamily: T.sans, fontSize: 10, fontWeight: 700, letterSpacing: "1.8px", textTransform: "uppercase", color: MB.ink }}>
                  Top stories
                </p>
                {numbered.map((story, i) => (
                  <table key={story.slug} role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
                    <tbody>
                      <tr>
                        <td style={{ padding: "9px 0", borderBottom: `1px solid #eee7d2` }}>
                          <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
                            <tbody>
                              <tr>
                                <td style={{ width: 34, verticalAlign: "top", fontFamily: T.sans, fontSize: 26, fontWeight: 900, color: MB.mustard }}>
                                  {i + 2}
                                </td>
                                <td>
                                  <div style={{ margin: "1px 0" }}>
                                    <a href={story.url} target="_blank" rel="noopener noreferrer" style={{ fontFamily: T.sans, fontSize: 15, fontWeight: 800, color: MB.ink, textDecoration: "none" }}>
                                      {story.title}
                                    </a>
                                  </div>
                                  <p style={{ ...body(MB.soft, 13), margin: "3px 0 0" }}>{trim(story.summary, 20)}</p>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {panel ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 16px" }}>
          <tbody>
            <tr>
              <td style={{ background: MB.panel, padding: "14px 16px" }}>
                <Kicker color={MB.ink}>Worth a closer look · {panel.tag}</Kicker>
                <div style={{ margin: "4px 0" }}>{title(panel, 17, MB.ink)}</div>
                <p style={{ ...body(MB.soft, 13), margin: "0 0 6px" }}>{trim(panel.summary, 30)}</p>
                {readMore(panel, MB.mustardDark)}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      {alternating.map((story, i) => {
        const img = (
          <td className="em-col" style={{ width: "40%", verticalAlign: "top" }}>
            {story.image ? <StoryImage story={story} width={214} /> : <ImageFallback story={story} height={130} />}
          </td>
        );
        const txt = (
          <td className="em-col" style={{ verticalAlign: "top", padding: i % 2 ? "0 12px 0 0" : "0 0 0 12px" }}>
            <Kicker color={MB.mustardDark}>{story.tag}</Kicker>
            <div style={{ margin: "3px 0" }}>{title(story, 15, MB.ink)}</div>
            <p style={{ ...body(MB.soft, 13), margin: "0 0 5px" }}>{trim(story.summary, 20)}</p>
          </td>
        );
        return (
          <table key={story.slug} role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 14px" }}>
            <tbody>
              <tr>{i % 2 ? [txt, img] : [img, txt]}</tr>
            </tbody>
          </table>
        );
      })}
      {extras.fact ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: "0 0 14px" }}>
          <tbody>
            <tr>
              <td style={{ background: MB.ink, padding: "14px 16px" }}>
                <Kicker color={MB.mustard}>Key fact</Kicker>
                <p style={{ ...body("#f4f1e8", 14), margin: "6px 0 0", fontFamily: T.serif, fontStyle: "italic" }}>
                  {extras.fact}
                </p>
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}
      <Cta href={c.siteUrl} label="Read everything" />
    </EmailShell>
  );
}

// ── Dispatcher ─────────────────────────────────────────────────────────────

export function EditorialEmail({ format, c, logoSrc, unsubscribeUrl, webUrl }: P & { format: string }) {
  const props = { c, logoSrc, unsubscribeUrl, webUrl };
  switch (normalizeFormatId(format)) {
    case "classic_newspaper":
      return <ClassicNewspaper {...props} />;
    case "editorial_magazine":
      return <EditorialMagazine {...props} />;
    case "executive_edition":
      return <ExecutiveEdition {...props} />;
    case "immersive_edition":
      return <ImmersiveEdition {...props} />;
    case "minimalist_edition":
      return <MinimalistEdition {...props} />;
    case "insight_edition":
      return <InsightEdition {...props} />;
    case "spotlight_edition":
      return <SpotlightEdition {...props} />;
    case "modern_brief":
      return <ModernBrief {...props} />;
    default:
      return <ClassicNewspaper {...props} />;
  }
}

// ── Portrait thumbnails (distinct miniature layouts for the gallery) ────────

const bar = (w: string | number, h = 4, color = "#c9c4b8"): React.CSSProperties => ({
  width: w,
  height: h,
  background: color,
  borderRadius: 1,
  marginBottom: 4,
});
const flexBox = (flex: number, bg = "#dcd7cb"): React.CSSProperties => ({
  flex,
  minHeight: 8,
  background: bg,
  borderRadius: 2,
  marginBottom: 5,
});
const twoCols = (): React.CSSProperties => ({ display: "flex", gap: 5, flex: 1, minHeight: 8 });
const col: React.CSSProperties = { flex: 1, minWidth: 0 };

export function EditorialThumb({ format }: { format: string }) {
  const id = normalizeFormatId(format);
  let body: React.ReactNode;
  switch (id) {
    case "classic_newspaper":
      body = (
        <div style={{ background: "#f7f2e3", padding: 6, flex: 1, display: "flex", flexDirection: "column", borderRadius: 2 }}>
          <div style={bar("70%", 7, "#1a1610")} />
          <div style={{ borderTop: "1px solid #1a1610", borderBottom: "3px double #1a1610", height: 5, marginBottom: 5 }} />
          <div style={flexBox(3)} />
          <div style={twoCols()}>
            <div style={col}>
              <div style={bar("95%", 4, "#1a1610")} />
              <div style={bar("80%")} />
              <div style={bar("88%")} />
            </div>
            <div style={col}>
              <div style={bar("95%", 4, "#1a1610")} />
              <div style={bar("85%")} />
              <div style={bar("70%", 4, "#a31e2b")} />
            </div>
          </div>
          <div style={bar("60%", 5, "#a31e2b")} />
        </div>
      );
      break;
    case "editorial_magazine":
      body = (
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <div style={bar("90%", 10, "#161319")} />
          <div style={{ height: 6, background: "#c8102e", marginBottom: 5 }} />
          <div style={flexBox(3)} />
          <div style={{ background: "#c8102e", borderRadius: 2, padding: 5, marginBottom: 5 }}>
            <div style={bar("80%", 4, "#ffffff")} />
            <div style={bar("60%", 3, "#f3d9de")} />
          </div>
          <div style={twoCols()}>
            <div style={col}>
              <div style={flexBox(2)} />
            </div>
            <div style={col}>
              <div style={bar("90%")} />
              <div style={bar("70%")} />
            </div>
          </div>
        </div>
      );
      break;
    case "executive_edition":
      body = (
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <div style={{ background: "#12233f", borderRadius: 2, padding: 6, marginBottom: 5 }}>
            <div style={bar("70%", 6, "#ffffff")} />
            <div style={bar("90%", 3, "#93a9c4")} />
          </div>
          <div style={{ background: "#e8eef6", borderLeft: "3px solid #2f5a8a", padding: 4, marginBottom: 5 }}>
            <div style={bar("85%", 4, "#10233c")} />
            <div style={bar("70%", 3, "#41506a")} />
          </div>
          <div style={twoCols()}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ ...col, background: "#eef1f6", borderRadius: 2, padding: 4 }}>
                <div style={bar("65%", 3, "#7f8ea3")} />
                <div style={bar("85%", 4, "#10233c")} />
              </div>
            ))}
          </div>
          <div style={bar("75%")} />
        </div>
      );
      break;
    case "immersive_edition":
      body = (
        <div style={{ background: "#1c2420", borderRadius: 2, padding: 6, flex: 1, display: "flex", flexDirection: "column" }}>
          <div style={flexBox(4, "#5a6b60")} />
          <div style={bar("75%", 6, "#eef2ec")} />
          <div style={flexBox(2, "#414f46")} />
          <div style={bar("55%", 4, "#8fbf9f")} />
          <div style={bar("90%", 3, "#7f9384")} />
        </div>
      );
      break;
    case "minimalist_edition":
      body = (
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <div style={bar("60%", 9, "#111111")} />
          <div style={{ borderTop: "1px solid #111", marginBottom: 6 }} />
          <div style={{ display: "flex", gap: 5, marginBottom: 8 }}>
            <div style={{ ...col, height: 26, background: "#e6e6e6", borderRadius: 1 }} />
            <div style={col}>
              <div style={bar("85%", 4, "#111")} />
              <div style={bar("70%")} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 5 }}>
            <div style={col}>
              <div style={bar("85%", 4, "#111")} />
              <div style={bar("70%")} />
            </div>
            <div style={{ ...col, height: 26, background: "#e6e6e6", borderRadius: 1 }} />
          </div>
        </div>
      );
      break;
    case "insight_edition":
      body = (
        <div style={{ background: "#f3f6f1", padding: 6, flex: 1, display: "flex", flexDirection: "column", borderRadius: 2 }}>
          <div style={{ borderTop: "2px solid #1e4b3b", marginBottom: 5 }} />
          <div style={flexBox(3)} />
          <div style={{ background: "#e1efe6", borderLeft: "3px solid #1e6a4e", padding: 4, marginBottom: 5 }}>
            <div style={bar("90%", 3, "#1e6a4e")} />
            <div style={bar("75%", 3, "#3f574c")} />
          </div>
          <div style={{ background: "#e1efe6", padding: 4, marginBottom: 5 }}>
            <div style={bar("80%", 3, "#1e6a4e")} />
            <div style={bar("65%", 3, "#3f574c")} />
          </div>
          <div style={bar("85%", 4, "#16352b")} />
        </div>
      );
      break;
    case "spotlight_edition":
      body = (
        <div style={{ background: "#faf4ea", padding: 6, flex: 1, display: "flex", flexDirection: "column", borderRadius: 2 }}>
          <div style={bar("60%", 7, "#33261a")} />
          <div style={{ borderTop: "1px solid #7a4f2c", borderBottom: "3px double #7a4f2c", height: 5, marginBottom: 5 }} />
          <div style={flexBox(3)} />
          <div style={{ background: "#f3e9d6", borderLeft: "3px solid #7a4f2c", padding: 4, marginBottom: 5 }}>
            <div style={bar("85%", 4, "#33261a")} />
            <div style={bar("50%", 3, "#557a94")} />
          </div>
          <div style={bar("80%")} />
        </div>
      );
      break;
    default: // modern_brief
      body = (
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <div style={bar("75%", 9, "#131313")} />
          <div style={{ width: 44, height: 5, background: "#d9a62e", marginBottom: 5 }} />
          <div style={flexBox(3)} />
          {[0, 1].map((i) => (
            <div key={i} style={{ display: "flex", gap: 5, marginBottom: 5, alignItems: "flex-start" }}>
              <div style={{ width: 10, height: 10, background: "#d9a62e", borderRadius: 0 }} />
              <div style={col}>
                <div style={bar("90%", 4, "#131313")} />
                <div style={bar("65%")} />
              </div>
            </div>
          ))}
          <div style={{ background: "#f7df9e", borderRadius: 2, padding: 4 }}>
            <div style={bar("80%", 4, "#131313")} />
          </div>
        </div>
      );
  }
  return <>{body}</>;
}
