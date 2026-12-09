"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { chooseEmailFormat, previewSampleEdition } from "@/app/actions";
import { FormatThumb } from "@/components/email/formats";
import Modal from "./Modal";
import {
  EMAIL_FORMATS,
  type EmailFormat,
  type Newsletter,
} from "@/lib/newsletters";

function LockIcon({ size = 12 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

const CATEGORIES = [
  ["all", "All formats"],
  ["standard", "Standard"],
  ["editorial", "Editorial"],
] as const;

const FILTERS = [
  ["all", "All"],
  ["free", "Free"],
  ["premium", "Premium"],
  ["image", "Image-led"],
  ["text", "Text-focused"],
] as const;

type Category = (typeof CATEGORIES)[number][0];
type Filter = (typeof FILTERS)[number][0];

function matches(f: EmailFormat, category: Category, filter: Filter): boolean {
  if (category !== "all" && f.category !== category) return false;
  switch (filter) {
    case "free":
      return !f.premium;
    case "premium":
      return f.premium;
    case "image":
      return f.imageLed;
    case "text":
      return !f.imageLed;
    default:
      return true;
  }
}

// The template gallery: a responsive grid of portrait previews grouped by
// category with access/format filters, a sticky header and footer, and a
// sandboxed full preview rendered by the exact production renderers (both the
// email and the web edition). Save persists the pick on this newsletter's
// subscription; premium formats stay server-gated at save time.
export default function NewsletterSampleModal({
  letter,
  onClose,
  signedIn,
  premium,
  initialFormat,
  supportedFormats,
  recommendedFormat,
  startInPreview,
  onSaved,
}: {
  letter: Newsletter;
  onClose: () => void;
  signedIn: boolean;
  premium: boolean;
  initialFormat?: string;
  // Formats the newsletter's template enables — defaults to the full set.
  supportedFormats?: string[];
  // The template's recommended pick — a badge only, never an overwrite.
  recommendedFormat?: string;
  // Open straight into the full-edition preview instead of the gallery.
  startInPreview?: boolean;
  onSaved?: (format: string) => void;
}) {
  const formats = supportedFormats?.length
    ? EMAIL_FORMATS.filter((item) => supportedFormats.includes(item.id))
    : EMAIL_FORMATS;
  const initial =
    formats.find((item) => item.id === initialFormat)?.id ?? formats[0].id;
  const [format, setFormat] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [previewing, setPreviewing] = useState(Boolean(startInPreview));
  const [category, setCategory] = useState<Category>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<"email" | "web">("email");
  const [mobile, setMobile] = useState(false);
  const [doc, setDoc] = useState<{ emailHtml: string; webHtml: string } | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: React.ReactNode } | null>(null);
  const [pending, startTransition] = useTransition();
  const [previewPending, startPreview] = useTransition();
  const active = formats.find((item) => item.id === format) ?? formats[0];
  const allowed = !active.premium || premium;
  const visible = formats.filter((item) => matches(item, category, filter));
  // Tab counts come from the formats this newsletter actually enables —
  // never hardcoded, so a restricted template's tabs stay truthful.
  const counts: Record<Category, number> = {
    all: formats.length,
    standard: formats.filter((item) => item.category === "standard").length,
    editorial: formats.filter((item) => item.category === "editorial").length,
  };

  const select = (item: EmailFormat) => {
    setFormat(item.id);
    setNote(null);
  };

  // The preview is rendered by the same components the mailer and the web
  // edition use — never a mock-up. Cached per (format, view isn't a render
  // input; both documents come back together).
  useEffect(() => {
    if (!previewing || doc) return;
    startPreview(async () => {
      const result = await previewSampleEdition({ letterId: letter.id, format });
      if ("ok" in result) setDoc(result);
      else setNote({ kind: "error", text: result.error });
    });
  }, [previewing, doc, letter.id, format]);

  const openPreview = (item: EmailFormat) => {
    select(item);
    setDoc(null);
    setView("email");
    setPreviewing(true);
  };

  const save = () => {
    if (!signedIn) {
      setNote({
        kind: "error",
        text: (
          <>
            Sign in to save your format. <Link href="/signin">Sign in</Link>
          </>
        ),
      });
      return;
    }
    setNote(null);
    startTransition(async () => {
      const result = await chooseEmailFormat(letter.id, active.id);
      if ("error" in result) {
        setNote({ kind: "error", text: result.error });
        return;
      }
      setSaved(active.id);
      onSaved?.(active.id);
      setNote({
        kind: "ok",
        text: `Saved — your ${letter.name} emails will use ${active.name}.`,
      });
    });
  };

  // Portalled to <body> so the card it opens from can't trap the fixed
  // overlay (transforms/stacking) or leak its card styles into the preview.
  return createPortal(
    <Modal label={`${letter.name} — Choose your edition`} onClose={onClose} size="gallery">
      <div className="fmt-gallery">
        <header className="fmt-head">
          <div className="fmt-head-title">
            <span className="fmt-head-kicker">Choose your edition</span>
            <h2 className="fmt-head-name">{letter.name}</h2>
          </div>
          <span className="fmt-head-cadence">Delivered {letter.cadence.toLowerCase()}</span>
        </header>

        {!previewing && (
          <div className="fmt-toolbar">
            <div className="fmt-tabs" role="tablist" aria-label="Format category">
              {CATEGORIES.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={category === id}
                  className={`fmt-tab${category === id ? " on" : ""}`}
                  onClick={() => setCategory(id)}
                >
                  {label} ({counts[id]})
                </button>
              ))}
            </div>
            <div className="fmt-tabs" role="group" aria-label="Filter formats">
              {FILTERS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  className={`fmt-tab fmt-filter${filter === id ? " on" : ""}`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="fmt-scroll">
          {!previewing ? (
            <div className="fmt-grid" role="radiogroup" aria-label="Email format">
              {visible.map((item) => {
                const locked = item.premium && !premium;
                const selected = format === item.id;
                return (
                  <div
                    key={item.id}
                    role="radio"
                    aria-checked={selected}
                    tabIndex={0}
                    className={`fmt-card${selected ? " selected" : ""}`}
                    onClick={() => select(item)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        select(item);
                      }
                    }}
                  >
                    <span className="fmt-card-thumb" aria-hidden="true">
                      <FormatThumb format={item.id} />
                    </span>
                    <span className="fmt-card-head">
                      <span className={`fmt-card-radio${selected ? " on" : ""}`} aria-hidden="true" />
                      <strong>
                        {locked && <LockIcon size={11} />} {item.name}
                      </strong>
                      {item.premium ? <span className="fmt-card-tag">Premium</span> : <span className="fmt-card-tag free">Free</span>}
                      {item.id === recommendedFormat && <span className="fmt-card-rec">Recommended</span>}
                    </span>
                    <span className="fmt-card-desc">{item.description}</span>
                    <span className="fmt-card-meta">
                      <span>{item.readTime}</span>
                      <span>{item.minStories}+ stories</span>
                      <span>{item.imageLed ? "Image-led" : "Text-focused"}</span>
                    </span>
                    <span className="fmt-card-actions">
                      <span
                        className="fmt-card-preview"
                        role="button"
                        tabIndex={0}
                        onClick={(event) => {
                          event.stopPropagation();
                          openPreview(item);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            event.stopPropagation();
                            openPreview(item);
                          }
                        }}
                      >
                        Preview edition
                      </span>
                    </span>
                  </div>
                );
              })}
              {!visible.length && (
                <p className="fmt-empty">No formats match that filter.</p>
              )}
            </div>
          ) : (
            <div className="fmt-preview">
              <div className="fmt-preview-bar">
                <button type="button" className="fmt-back" onClick={() => setPreviewing(false)}>
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                  All formats
                </button>
                <div className="fmt-preview-views">
                  <button
                    type="button"
                    className={`fmt-tab${view === "email" ? " on" : ""}`}
                    onClick={() => setView("email")}
                  >
                    Email
                  </button>
                  <button
                    type="button"
                    className={`fmt-tab${view === "web" ? " on" : ""}`}
                    onClick={() => setView("web")}
                  >
                    Web edition
                  </button>
                  <button
                    type="button"
                    className={`fmt-tab${!mobile ? " on" : ""}`}
                    onClick={() => setMobile(false)}
                  >
                    Desktop
                  </button>
                  <button
                    type="button"
                    className={`fmt-tab${mobile ? " on" : ""}`}
                    onClick={() => setMobile(true)}
                  >
                    Mobile
                  </button>
                </div>
                <button type="button" className="fmt-select" onClick={() => setPreviewing(false)}>
                  Select {active.name}
                </button>
              </div>
              <p className="fmt-preview-note">
                {active.name} — sample edition, rendered by the live {view === "email" ? "email" : "web"} renderer
                {!allowed && " · premium preview"}
              </p>
              {previewPending || !doc ? (
                <div className="fmt-frame-loading" role="status">
                  Rendering {active.name}…
                </div>
              ) : (
                <iframe
                  title={`${active.name} ${view} preview`}
                  className={`fmt-frame${view === "web" ? " web" : ""}`}
                  style={mobile ? { maxWidth: 400 } : undefined}
                  srcDoc={view === "email" ? doc.emailHtml : doc.webHtml}
                  sandbox=""
                />
              )}
            </div>
          )}
        </div>

        <footer className="fmt-footer">
          <div className="fmt-footer-info">
            <span className="fmt-footer-selected">
              Selected: <strong>{active.name}</strong>
              {active.premium ? " · Premium" : ""}
            </span>
            {note && (
              <p className={`form-note ${note.kind}`} role="status">
                {note.text}
              </p>
            )}
          </div>
          <div className="fmt-footer-actions">
            <button type="button" className="button outline" onClick={onClose}>
              Cancel
            </button>
            {allowed ? (
              <button
                type="button"
                className="button"
                onClick={save}
                disabled={pending || (signedIn && saved === format)}
              >
                {pending ? "Saving…" : signedIn && saved === format ? "Saved ✓" : `Save preference`}
              </button>
            ) : (
              <Link href="/subscribe" className="button">
                <LockIcon size={12} /> Upgrade for {active.name}
              </Link>
            )}
          </div>
        </footer>
      </div>
    </Modal>,
    document.body,
  );
}
