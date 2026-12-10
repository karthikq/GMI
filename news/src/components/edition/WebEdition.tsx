// The web edition — the richer counterpart of the email formats. Where the
// mailers are constrained to 600px tables, these pages can use grid, flex,
// asymmetric arrangements and large photography. Rendered by the
// /edition/[id] route for real deliveries and by the format picker's web
// preview via the same component, so what subscribers see is identical.

import type { EditionContent, EditionStory } from "@/lib/editionContent";
import { normalizeFormatId } from "@/lib/newsletterFormats";

// ── Shared stylesheet (class-based; email-safe rules don't apply here) ──────

export const WEB_CSS = `
.we{--wink:#14171c;--wsoft:#4a5059;--wmute:#7a808a;--wline:#dcdad3;--waccent:#c8102e;--wpaper:#f5f4f0;
background:var(--wpaper);color:var(--wink);min-height:100vh;
font-family:Inter,system-ui,-apple-system,sans-serif;font-size:16px;line-height:1.6;padding:0 0 56px}
.we *{box-sizing:border-box}
.we-inner{max-width:960px;margin:0 auto;padding:0 24px}
.we-wide{max-width:1160px}
.we-serif{font-family:Newsreader,Georgia,'Times New Roman',serif}
.we a{color:inherit;text-decoration:none}
.we a:hover{color:var(--waccent)}
.we-kick{font-size:11px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--waccent);margin:0}
.we-cap{font-size:12px;color:var(--wmute);margin:6px 0 0}
.we-img{width:100%;display:block;border-radius:2px}
.we-h1{font-family:Newsreader,Georgia,serif;font-size:clamp(28px,4.5vw,44px);font-weight:800;line-height:1.08;margin:8px 0}
.we-h2{font-family:Newsreader,Georgia,serif;font-size:clamp(22px,3vw,30px);font-weight:700;line-height:1.15;margin:6px 0}
.we-h3{font-family:Newsreader,Georgia,serif;font-size:19px;font-weight:700;line-height:1.25;margin:4px 0}
.we-lede{font-size:18px;line-height:1.65;color:var(--wsoft);margin:12px 0}
.we-sum{color:var(--wsoft);margin:8px 0}
.we-meta{font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--wmute);margin:8px 0}
.we-read{font-size:13px;font-weight:700;letter-spacing:.04em;color:var(--waccent)}
.we-rule{border:0;border-top:1px solid var(--wline);margin:32px 0}
.we-grid2{display:grid;grid-template-columns:1fr 1fr;gap:32px}
.we-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
.we-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:28px;align-items:start;padding:28px 0;border-top:1px solid var(--wline)}
.we-row.flip{grid-template-columns:minmax(0,3fr) minmax(0,2fr)}
.we-quote{border-top:1px solid var(--wink);border-bottom:1px solid var(--wink);margin:40px 0;padding:28px 8vw;text-align:center}
.we-quote p{font-family:Newsreader,Georgia,serif;font-size:clamp(20px,2.6vw,27px);font-style:italic;line-height:1.4;margin:0}
.we-quote cite{display:block;margin-top:12px;font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;font-style:normal;color:var(--waccent)}
.we-foot{max-width:960px;margin:56px auto 0;padding:20px 24px 0;border-top:2px solid var(--wink);font-size:13px;color:var(--wmute)}
.we-foot a{color:var(--waccent);font-weight:600;margin-right:14px}
.we-mast{border-bottom:3px double var(--wink);padding:36px 0 0;text-align:center}
.we-mast .we-name{font-family:Newsreader,Georgia,serif;font-size:clamp(38px,6vw,62px);font-weight:900;line-height:1;letter-spacing:-.01em}
.we-mast .we-strip{display:flex;justify-content:space-between;gap:16px;border-top:1px solid var(--wink);border-bottom:1px solid var(--wink);margin-top:14px;padding:8px 0;font-size:10px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--wmute)}
.we-list{padding:0;margin:0;list-style:none}
.we-list li{padding:12px 0;border-bottom:1px solid var(--wline);display:flex;justify-content:space-between;gap:16px;align-items:baseline}
.we-list .we-h3{margin:0}
@media (max-width:760px){.we-grid2,.we-grid3,.we-row,.we-row.flip{grid-template-columns:1fr}.we-mast .we-name{font-size:40px}}
`;

const fmtCss = `
/* Classic Newspaper */
.we-classic_newspaper{--wpaper:#f7f2e3;--wink:#1a1610;--wsoft:#453f32;--wmute:#7d7462;--waccent:#a31e2b;--wline:#d9d1b9}
/* Editorial Magazine */
.we-editorial_magazine{--wpaper:#ffffff;--wink:#161319;--wsoft:#4a4550;--wmute:#8b8494;--wline:#e6e1ea}
.we-editorial_magazine .we-mast{text-align:left;border-bottom:none;padding-bottom:0}
.we-editorial_magazine .we-name{font-size:clamp(48px,8vw,88px);letter-spacing:-.03em}
.we-banner{background:var(--waccent);color:#fff;text-align:center;font-size:11px;font-weight:700;letter-spacing:.22em;text-transform:uppercase;padding:10px 16px}
.we-feature{background:var(--waccent);color:#fff;padding:clamp(24px,4vw,48px);display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:32px;align-items:center}
.we-feature .we-h2,.we-feature a{color:#fff}
.we-feature .we-sum{color:#f3d9de}
.we-feature .we-kick{color:#f6c8cf}
.we-feature .we-read{color:#fff;border-bottom:1px solid #fff}
@media (max-width:760px){.we-feature{grid-template-columns:1fr}}
/* Executive Edition */
.we-executive_edition{--wpaper:#f4f7fb;--wink:#10233c;--wsoft:#41506a;--wmute:#7f8ea3;--waccent:#2f5a8a;--wline:#d5deeb}
.we-exec-mast{background:#12233f;color:#fff;text-align:center;padding:36px 0 20px}
.we-exec-mast .we-name{font-family:Newsreader,Georgia,serif;font-size:clamp(30px,4.5vw,44px);font-weight:700}
.we-exec-mast .we-strip{display:flex;justify-content:space-between;gap:16px;max-width:960px;margin:16px auto 0;padding:10px 24px 0;border-top:1px solid #26405f;font-size:10px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#93a9c4}
.we-panel{background:#fff;border-left:3px solid #12233f;padding:20px 24px;margin:24px 0}
.we-panel.blue{background:#e8eef6;border-color:#2f5a8a}
.we-stat{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:1px;background:var(--wline);border:1px solid var(--wline);margin:24px 0}
.we-stat>div{background:#fff;padding:14px 18px}
.we-stat b{font-family:Newsreader,Georgia,serif;font-size:22px}
/* Immersive Edition */
.we-immersive_edition{--wpaper:#1c2420;--wink:#eef2ec;--wsoft:#b9c6ba;--wmute:#7f9384;--waccent:#8fbf9f;--wline:#33513f}
.we-immersive_edition a:hover{color:var(--waccent)}
.we-imm-mast{position:relative;margin:0 -24px}
.we-imm-mast img{width:100%;max-height:72vh;object-fit:cover;display:block}
.we-imm-head{padding:28px 0 8px}
.we-imm-card{background:#232f29;padding-bottom:20px;margin-bottom:36px}
.we-imm-card .we-txt{padding:18px 22px 0}
.we-immersive_edition .we-quote{border-color:var(--wline)}
/* Minimalist Edition */
.we-minimalist_edition{--wpaper:#ffffff;--wink:#111;--wsoft:#3d3d3d;--wmute:#8a8a8a;--waccent:#111;--wline:#e4e4e4}
.we-minimalist_edition .we-name{font-size:clamp(44px,7vw,76px)}
.we-minimalist_edition .we-read{border-bottom:1px solid #111}
/* Insight Edition */
.we-insight_edition{--wpaper:#f3f6f1;--wink:#16352b;--wsoft:#3f574c;--wmute:#7b8f83;--waccent:#1e6a4e;--wline:#cfe0d4}
.we-insight_edition .we-panel{background:#e1efe6;border-color:#1e6a4e}
.we-insight_edition .we-quote{border-color:#1e4b3b}
/* Spotlight Edition */
.we-spotlight_edition{--wpaper:#faf4ea;--wink:#33261a;--wsoft:#5d4d3c;--wmute:#97887a;--waccent:#7a4f2c;--wline:#e6d9c5}
.we-spotlight_edition .we-quote{background:#f3e9d6;border:0;border-left:3px solid #7a4f2c;text-align:left;padding:24px 32px}
.we-spotlight_edition .we-quote cite{color:#557a94}
/* Modern Brief */
.we-modern_brief{--wpaper:#ffffff;--wink:#131313;--wsoft:#44403a;--wmute:#8a857a;--waccent:#9a7414;--wline:#eee7d2}
.we-modern_brief .we-name{font-family:Inter,system-ui,sans-serif;font-size:clamp(38px,6vw,64px);font-weight:900;letter-spacing:-.03em;text-align:left}
.we-modern_brief .we-mast{text-align:left;border-bottom:none}
.we-modern_brief .we-mast .we-strip{border-top:none}
.we-bar{width:72px;height:8px;background:#d9a62e;margin:8px 0 14px}
.we-num{display:grid;grid-template-columns:56px 1fr;gap:16px;padding:16px 0;border-bottom:1px solid var(--wline);align-items:start}
.we-num b{font-family:Inter,system-ui,sans-serif;font-size:34px;font-weight:900;color:#d9a62e;line-height:1}
.we-hlpanel{background:#f7df9e;padding:24px 28px;margin:28px 0}
.we-hlpanel .we-kick{color:#131313}
/* Standard formats — shared web vocabulary */
.we-dark{--wpaper:#23262b;--wink:#f0ede6;--wsoft:#c9c4b8;--wmute:#a8a396;--waccent:#c8a45d;--wline:#3a3f47}
.we-card{border:1px solid var(--wline);background:#fff;padding:18px 20px}
.we-dark .we-card{background:#2b2f35;border-color:#3a3f47}
.we-std-mast{text-align:center;padding:32px 0 20px;border-bottom:2px solid var(--wink)}
.we-std-mast .we-name{font-family:Newsreader,Georgia,serif;font-size:clamp(30px,5vw,44px);font-weight:800}
.we-letter p{font-family:Newsreader,Georgia,serif;font-size:17px;line-height:1.75}
.we-ol{padding:0;margin:0;list-style:none;counter-reset:n}
.we-ol li{counter-increment:n;display:grid;grid-template-columns:44px 1fr;gap:14px;padding:16px 0;border-bottom:1px solid var(--wline)}
.we-ol li::before{content:counter(n) ".";font-family:Newsreader,Georgia,serif;font-size:24px;font-weight:700;color:var(--waccent)}
`;

// ── Small shared pieces ─────────────────────────────────────────────────────

type WP = { c: EditionContent; unsubscribeUrl?: string; logoSrc?: string };

const trim = (text: string, max: number): string => {
  const words = text.trim().split(/\s+/);
  return words.length > max ? `${words.slice(0, max).join(" ")}…` : text;
};

const Img = ({ story, cls = "we-img" }: { story: EditionStory; cls?: string }) =>
  story.image ? (
    <a href={story.url}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={cls} src={story.image} alt={story.title} />
    </a>
  ) : null;

const Cap = ({ story }: { story: EditionStory }) =>
  story.caption || story.imageCredit ? (
    <p className="we-cap">
      {story.caption}
      {story.caption && story.imageCredit ? " · " : ""}
      {story.imageCredit ? `Photograph: ${story.imageCredit}` : ""}
    </p>
  ) : null;

const Kicker = ({ children }: { children: React.ReactNode }) => <p className="we-kick">{children}</p>;

const Meta = ({ story }: { story: EditionStory }) => (
  <p className="we-meta">
    {[story.tag, story.author ? `By ${story.author}` : null, `${story.readMinutes} min read`].filter(Boolean).join("  ·  ")}
  </p>
);

const Read = ({ story, label = "Read the full story →" }: { story: EditionStory; label?: string }) => (
  <a className="we-read" href={story.url}>
    {label}
  </a>
);

const Foot = ({ c, unsubscribeUrl }: WP) => (
  <footer className="we-foot">
    <p>
      <a href={c.siteUrl}>Good Morning Indian</a>
      <a href={`${c.siteUrl}/newsletters`}>Manage preferences</a>
      <a href={unsubscribeUrl ?? `${c.siteUrl}/newsletters`}>Unsubscribe</a>
    </p>
    <p>© {new Date().getFullYear()} Good Morning Indian · Reported with care</p>
  </footer>
);

const Mast = ({ c, name }: { c: EditionContent; name?: React.CSSProperties }) => (
  <header className="we-mast">
    <div className="we-name we-serif" style={name}>{c.letterName}</div>
    <div className="we-strip">
      <span>{c.volNumber ?? "GMI EDITION"}</span>
      <span>{c.editionDate}</span>
      <span>Reported with care</span>
    </div>
  </header>
);

const StoryRow = ({ story, flip }: { story: EditionStory; flip?: boolean }) => {
  const img = (
    <div>
      <Img story={story} />
      <Cap story={story} />
    </div>
  );
  const txt = (
    <div>
      <Kicker>{story.tag}</Kicker>
      <a href={story.url}><h3 className="we-h3">{story.title}</h3></a>
      <p className="we-sum">{trim(story.summary, 34)}</p>
      <Meta story={story} />
      <Read story={story} />
    </div>
  );
  return (
    <article className={flip ? "we-row flip" : "we-row"}>
      {flip ? [txt, img] : [img, txt]}
    </article>
  );
};

const Quote = ({ c }: WP) =>
  c.extras.quote ? (
    <blockquote className="we-quote">
      <p>&ldquo;{c.extras.quote.text}&rdquo;</p>
      {c.extras.quote.attribution ? <cite>— {c.extras.quote.attribution}</cite> : null}
    </blockquote>
  ) : null;

const Markets = ({ c }: WP) =>
  c.extras.markets?.length ? (
    <div className="we-stat">
      {c.extras.markets.map((m) => (
        <div key={m.name}>
          <div className="we-kick">{m.name}</div>
          <b>{m.value}</b>
          <div style={{ color: m.change == null ? "#7a808a" : m.change >= 0 ? "#0f7a4d" : "#c8102e", fontWeight: 700 }}>
            {m.change == null ? "—" : `${m.change >= 0 ? "+" : ""}${m.change.toFixed(2)}%`}
          </div>
        </div>
      ))}
    </div>
  ) : null;

const List = ({ stories, label }: { stories: EditionStory[]; label: string }) =>
  stories.length ? (
    <section>
      <hr className="we-rule" />
      <Kicker>{label}</Kicker>
      <ul className="we-list">
        {stories.map((story) => (
          <li key={story.slug}>
            <a href={story.url}><h3 className="we-h3">{story.title}</h3></a>
            <span className="we-meta" style={{ margin: 0, whiteSpace: "nowrap" }}>{story.readMinutes} min</span>
          </li>
        ))}
      </ul>
    </section>
  ) : null;

// ── Editorial formats ────────────────────────────────────────────────────────

function WebClassic({ c, unsubscribeUrl }: WP) {
  const [lead, ...rest] = c.stories;
  const cols = rest.slice(0, 2);
  const secondary = rest.slice(2, 5);
  const brief = rest.slice(5);
  return (
    <div className="we we-classic_newspaper">
      <div className="we-inner">
        <Mast c={c} />
        {lead && (
          <article style={{ padding: "32px 0 8px" }}>
            <Img story={lead} />
            <Cap story={lead} />
            <div style={{ textAlign: "center", maxWidth: 720, margin: "18px auto 0" }}>
              <Kicker>{lead.tag}</Kicker>
              <a href={lead.url}><h1 className="we-h1">{lead.title}</h1></a>
              <Meta story={lead} />
              <p className="we-lede">{lead.summary}</p>
              <Read story={lead} />
            </div>
          </article>
        )}
        <hr className="we-rule" style={{ borderTop: "3px double var(--wink)" }} />
        <div className="we-grid2">
          {cols.map((story) => (
            <article key={story.slug}>
              <Img story={story} />
              <Kicker>{story.tag}</Kicker>
              <a href={story.url}><h3 className="we-h3">{story.title}</h3></a>
              <p className="we-sum">{trim(story.summary, 30)}</p>
              <Read story={story} />
            </article>
          ))}
        </div>
        <Quote c={c} />
        {secondary.map((story, i) => (
          <StoryRow key={story.slug} story={story} flip={i % 2 === 1} />
        ))}
        <List stories={brief} label="In brief" />
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

function WebMagazine({ c, unsubscribeUrl }: WP) {
  const [lead, ...rest] = c.stories;
  const feature = rest[0];
  const rows = rest.slice(1, 4);
  const more = rest.slice(4);
  return (
    <div className="we we-editorial_magazine">
      <div className="we-inner">
        <Mast c={c} />
      </div>
      <div className="we-banner">The editorial edition · {c.editionDate}</div>
      <div className="we-inner">
        {lead && (
          <article style={{ padding: "32px 0" }}>
            <Kicker>Cover story · {lead.tag}</Kicker>
            <a href={lead.url}><h1 className="we-h1">{lead.title}</h1></a>
            <Img story={lead} />
            <p className="we-lede">{lead.summary}</p>
            <Read story={lead} label="Continue reading →" />
          </article>
        )}
      </div>
      {feature && (
        <div className="we-feature">
          <div>
            <Kicker>Featured · {feature.tag}</Kicker>
            <a href={feature.url}><h2 className="we-h2">{feature.title}</h2></a>
            <p className="we-sum">{feature.summary}</p>
            <Read story={feature} label="Continue reading →" />
          </div>
          <Img story={feature} />
        </div>
      )}
      <div className="we-inner">
        {rows.map((story, i) => (
          <StoryRow key={story.slug} story={story} flip={i % 2 === 1} />
        ))}
        <List stories={more} label="Also in this issue" />
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

function WebExecutive({ c, unsubscribeUrl }: WP) {
  const [lead, ...rest] = c.stories;
  const spotlight = rest[0];
  const cols = rest.slice(1, 3);
  const more = rest.slice(3);
  const takeaways = [lead, ...rest].filter((s): s is EditionStory => Boolean(s?.whyItMatters)).slice(0, 4);
  return (
    <div className="we we-executive_edition">
      <header className="we-exec-mast">
        <div className="we-kick" style={{ color: "#93a9c4" }}>Good Morning Indian</div>
        <div className="we-name">{c.letterName}</div>
        <div className="we-strip">
          <span>{c.volNumber ?? "GMI EDITION"}</span>
          <span>{c.editionDate}</span>
          <span>Executive briefing</span>
        </div>
      </header>
      <div className="we-inner">
        {lead && (
          <>
            <div className="we-panel">
              <Kicker>Executive summary</Kicker>
              <p className="we-sum" style={{ margin: "8px 0 0" }}>
                Good morning{c.extras.greetingName ? `, ${c.extras.greetingName}` : ""} — {trim(lead.summary, 50)}
              </p>
            </div>
            <article>
              <Kicker>{lead.tag} · Lead story</Kicker>
              <a href={lead.url}><h1 className="we-h1">{lead.title}</h1></a>
              <Meta story={lead} />
              <Img story={lead} />
              <p className="we-lede">{lead.summary}</p>
              {lead.lead ? <p className="we-sum">{trim(lead.lead, 80)}</p> : null}
              <Read story={lead} />
            </article>
          </>
        )}
        {spotlight && (
          <div className="we-panel blue">
            <Kicker>Industry spotlight · {spotlight.tag}</Kicker>
            <a href={spotlight.url}><h3 className="we-h3">{spotlight.title}</h3></a>
            <p className="we-sum">{spotlight.summary}</p>
            <Read story={spotlight} />
          </div>
        )}
        <Markets c={c} />
        <div className="we-grid2">
          {cols.map((story) => (
            <article key={story.slug} className="we-card">
              <Kicker>{story.tag}</Kicker>
              <a href={story.url}><h3 className="we-h3">{story.title}</h3></a>
              <p className="we-sum">{trim(story.summary, 30)}</p>
              <Read story={story} />
            </article>
          ))}
        </div>
        {takeaways.length ? (
          <div className="we-panel">
            <Kicker>Key business takeaways</Kicker>
            {takeaways.map((story) => (
              <p key={story.slug} className="we-sum" style={{ borderLeft: "2px solid #93a9c4", paddingLeft: 14 }}>
                <strong>{story.tag}:</strong> {story.whyItMatters}
              </p>
            ))}
          </div>
        ) : null}
        <List stories={more} label="Also in this edition" />
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

function WebImmersive({ c, unsubscribeUrl }: WP) {
  const [lead, ...rest] = c.stories;
  const features = rest.filter((s) => s.image).slice(0, 4);
  const supporting = rest.filter((s) => !features.includes(s));
  return (
    <div className="we we-immersive_edition">
      <div className="we-inner">
        <div className="we-strip" style={{ display: "flex", justifyContent: "space-between", padding: "18px 0", fontSize: 10, fontWeight: 700, letterSpacing: ".18em", textTransform: "uppercase", color: "var(--waccent)" }}>
          <span>{c.letterName}</span>
          <span>{c.editionDate}</span>
        </div>
      </div>
      {lead && (
        <article>
          <div className="we-inner">
            <div className="we-imm-mast"><Img story={lead} /></div>
            <div className="we-imm-head">
              <Kicker>{lead.tag} · The cover photograph</Kicker>
              <a href={lead.url}><h1 className="we-h1">{lead.title}</h1></a>
              <p className="we-lede">{lead.summary}</p>
              <Cap story={lead} />
              <Read story={lead} />
            </div>
          </div>
        </article>
      )}
      <div className="we-inner" style={{ marginTop: 24 }}>
        {features.map((story) => (
          <article key={story.slug} className="we-imm-card">
            <Img story={story} />
            <div className="we-txt">
              <Kicker>{story.tag}</Kicker>
              <a href={story.url}><h2 className="we-h2">{story.title}</h2></a>
              <p className="we-sum">{trim(story.summary, 40)}</p>
              <Cap story={story} />
              <Read story={story} />
            </div>
          </article>
        ))}
        <List stories={supporting} label="Also in this edition" />
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

function WebMinimalist({ c, unsubscribeUrl }: WP) {
  return (
    <div className="we we-minimalist_edition">
      <div className="we-inner">
        <Mast c={c} />
        <p className="we-lede" style={{ margin: "28px 0" }}>{c.stories.length} stories — nothing else.</p>
        {c.stories.map((story, i) => (
          <StoryRow key={story.slug} story={story} flip={i % 2 === 1} />
        ))}
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

function WebInsight({ c, unsubscribeUrl }: WP) {
  const [lead, ...rest] = c.stories;
  const takeaways = [lead, ...rest].filter((s): s is EditionStory => Boolean(s?.whyItMatters)).slice(0, 4);
  return (
    <div className="we we-insight_edition">
      <div className="we-inner">
        <Mast c={c} />
        {lead && (
          <article style={{ padding: "28px 0" }}>
            <Img story={lead} />
            <Cap story={lead} />
            <Kicker>{lead.tag}</Kicker>
            <a href={lead.url}><h1 className="we-h1">{lead.title}</h1></a>
            <p className="we-lede">{lead.summary}</p>
            <Read story={lead} />
          </article>
        )}
        {lead?.whyItMatters ? (
          <div className="we-panel">
            <Kicker>Why it matters</Kicker>
            <p className="we-sum" style={{ margin: "8px 0 0" }}>{lead.whyItMatters}</p>
          </div>
        ) : null}
        {takeaways.length ? (
          <div className="we-panel">
            <Kicker>Key takeaways</Kicker>
            {takeaways.map((story) => (
              <p key={story.slug} className="we-sum" style={{ borderLeft: `2px solid var(--waccent)`, paddingLeft: 14 }}>
                <strong>{story.tag}:</strong> {story.whyItMatters}
              </p>
            ))}
          </div>
        ) : null}
        <Markets c={c} />
        <Quote c={c} />
        {rest.map((story, i) => (
          <StoryRow key={story.slug} story={story} flip={i % 2 === 1} />
        ))}
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

function WebSpotlight({ c, unsubscribeUrl }: WP) {
  const [lead, ...rest] = c.stories;
  const community = rest.slice(0, 3);
  const more = rest.slice(3);
  return (
    <div className="we we-spotlight_edition">
      <div className="we-inner">
        <Mast c={c} />
        {lead && (
          <article style={{ padding: "32px 0" }}>
            <Img story={lead} />
            <Cap story={lead} />
            <Kicker>{lead.tag} · Featured</Kicker>
            <a href={lead.url}><h1 className="we-h1" style={{ fontStyle: "italic" }}>{lead.title}</h1></a>
            <Meta story={lead} />
            <p className="we-lede">{lead.summary}</p>
            <Read story={lead} />
          </article>
        )}
        <Quote c={c} />
        {community.length ? <Kicker>In the community</Kicker> : null}
        {community.map((story, i) => (
          <StoryRow key={story.slug} story={story} flip={i % 2 === 1} />
        ))}
        <List stories={more} label="Also this week" />
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

function WebModern({ c, unsubscribeUrl }: WP) {
  const [lead, ...rest] = c.stories;
  const numbered = rest.slice(0, 3);
  const panel = rest[3];
  const more = rest.slice(4);
  return (
    <div className="we we-modern_brief">
      <div className="we-inner">
        <Mast c={c} />
        <div className="we-bar" />
        {lead && (
          <article style={{ padding: "8px 0 24px" }}>
            <Img story={lead} />
            <Kicker>{lead.tag} · Top story</Kicker>
            <a href={lead.url}><h1 className="we-h1" style={{ fontFamily: "Inter,system-ui,sans-serif", fontWeight: 800 }}>{lead.title}</h1></a>
            <p className="we-lede">{lead.summary}</p>
            <Read story={lead} />
          </article>
        )}
        {numbered.length ? <Kicker>Top stories</Kicker> : null}
        {numbered.map((story, i) => (
          <div key={story.slug} className="we-num">
            <b>{i + 2}</b>
            <div>
              <a href={story.url}><h3 className="we-h3" style={{ fontFamily: "Inter,system-ui,sans-serif" }}>{story.title}</h3></a>
              <p className="we-sum" style={{ margin: "4px 0 0" }}>{trim(story.summary, 24)}</p>
            </div>
          </div>
        ))}
        {panel ? (
          <div className="we-hlpanel">
            <Kicker>Worth a closer look · {panel.tag}</Kicker>
            <a href={panel.url}><h3 className="we-h3">{panel.title}</h3></a>
            <p className="we-sum">{panel.summary}</p>
            <Read story={panel} />
          </div>
        ) : null}
        {more.map((story, i) => (
          <StoryRow key={story.slug} story={story} flip={i % 2 === 1} />
        ))}
        {c.extras.fact ? (
          <div className="we-hlpanel" style={{ background: "#131313", color: "#f4f1e8" }}>
            <Kicker>Key fact</Kicker>
            <p className="we-sum we-serif" style={{ fontStyle: "italic", color: "#f4f1e8" }}>{c.extras.fact}</p>
          </div>
        ) : null}
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

// ── Standard formats: shared web base, tuned per format ──────────────────────

function WebStandard({ format, c, unsubscribeUrl }: WP & { format: string }) {
  const id = normalizeFormatId(format);
  const dark = id === "deep_dive";
  const [lead, ...rest] = c.stories;
  const rows: EditionStory[][] = [];
  for (let i = 0; i < rest.length; i += 2) rows.push(rest.slice(i, i + 2));
  return (
    <div className={`we${dark ? " we-dark" : ""}`}>
      <div className="we-inner">
        <header className="we-std-mast">
          <div className="we-name">{c.letterName}</div>
          <p className="we-meta">{c.volNumber ? `${c.volNumber} · ` : ""}{c.editionDate}</p>
        </header>

        {id === "minimalist" ? (
          <div className="we-letter" style={{ maxWidth: 640, margin: "0 auto", padding: "24px 0" }}>
            <p>Good morning{c.extras.greetingName ? `, ${c.extras.greetingName}` : ""}.</p>
            <p>Here are {c.stories.length} stories worth your time today. Nothing else — just the news.</p>
            {c.stories.map((story, i) => (
              <p key={story.slug}>
                <strong>{i + 1}. {story.title}</strong>{" "}
                <span className="we-meta" style={{ display: "inline" }}>({story.tag})</span>
                <br />
                <span style={{ color: "var(--wsoft)" }}>{trim(story.summary, 32)}</span>
                <br />
                <a className="we-read" href={story.url}>{story.url}</a>
              </p>
            ))}
            <p>Until next time,<br />The {c.letterName} desk</p>
          </div>
        ) : (
          <>
            {lead && (
              <article style={{ padding: "28px 0" }}>
                {id !== "quick_read" && id !== "data_brief" ? <Img story={lead} /> : null}
                <Kicker>{lead.tag}{id === "deep_dive" ? " · In depth" : ""}</Kicker>
                <a href={lead.url}><h1 className="we-h1">{lead.title}</h1></a>
                <Meta story={lead} />
                <p className="we-lede">{lead.summary}</p>
                {lead.lead && id === "deep_dive" ? <p className="we-sum">{trim(lead.lead, 90)}</p> : null}
                {lead.whyItMatters ? (
                  <div className="we-panel" style={{ background: "transparent", borderLeftColor: "var(--waccent)" }}>
                    <Kicker>Why it matters</Kicker>
                    <p className="we-sum" style={{ margin: "8px 0 0" }}>{lead.whyItMatters}</p>
                  </div>
                ) : null}
                <Read story={lead} />
              </article>
            )}
            {id === "quick_read" ? (
              <ol className="we-ol">
                {c.stories.map((story) => (
                  <li key={story.slug}>
                    <span />
                    <div>
                      <Kicker>{story.tag}</Kicker>
                      <a href={story.url}><h3 className="we-h3">{story.title}</h3></a>
                      <p className="we-sum">{trim(story.summary, 36)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : id === "visual_edition" ? (
              <div className="we-grid2">
                {rest.map((story) => (
                  <article key={story.slug}>
                    <Img story={story} />
                    <Cap story={story} />
                    <Kicker>{story.tag}</Kicker>
                    <a href={story.url}><h3 className="we-h3">{story.title}</h3></a>
                    <p className="we-sum">{trim(story.summary, 20)}</p>
                  </article>
                ))}
              </div>
            ) : (
              <div className="we-grid2">
                {rest.map((story) => (
                  <article key={story.slug} className="we-card">
                    {id !== "data_brief" && story.image ? <Img story={story} /> : null}
                    <Kicker>{story.tag}</Kicker>
                    <a href={story.url}><h3 className="we-h3">{story.title}</h3></a>
                    <p className="we-sum">{trim(story.summary, 30)}</p>
                    <Read story={story} />
                  </article>
                ))}
              </div>
            )}
          </>
        )}
        <Markets c={c} />
        <Quote c={c} />
      </div>
      <Foot c={c} unsubscribeUrl={unsubscribeUrl} />
    </div>
  );
}

// ── Entry point ──────────────────────────────────────────────────────────────

export const WEB_STYLESHEET = WEB_CSS + fmtCss;

export default function WebEdition({ format, c, unsubscribeUrl }: WP & { format: string }) {
  const id = normalizeFormatId(format);
  switch (id) {
    case "classic_newspaper":
      return <WebClassic c={c} unsubscribeUrl={unsubscribeUrl} />;
    case "editorial_magazine":
      return <WebMagazine c={c} unsubscribeUrl={unsubscribeUrl} />;
    case "executive_edition":
      return <WebExecutive c={c} unsubscribeUrl={unsubscribeUrl} />;
    case "immersive_edition":
      return <WebImmersive c={c} unsubscribeUrl={unsubscribeUrl} />;
    case "minimalist_edition":
      return <WebMinimalist c={c} unsubscribeUrl={unsubscribeUrl} />;
    case "insight_edition":
      return <WebInsight c={c} unsubscribeUrl={unsubscribeUrl} />;
    case "spotlight_edition":
      return <WebSpotlight c={c} unsubscribeUrl={unsubscribeUrl} />;
    case "modern_brief":
      return <WebModern c={c} unsubscribeUrl={unsubscribeUrl} />;
    default:
      return <WebStandard format={id} c={c} unsubscribeUrl={unsubscribeUrl} />;
  }
}
