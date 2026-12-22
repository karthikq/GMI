"use client";

import Link from "next/link";
import { useState } from "react";

type Props = {
  autosavedAt: Date | null;
  draftFull: boolean;
  pending: boolean;
  canPublish: boolean;
  editing?: boolean;
  onPreview: () => void;
  onSaveDraft: () => void;
  onPublish: () => void;
  onSubmitReview: () => void;
  onSchedule: () => void;
  onCancel: () => void;
  onClear: () => void;
};

const timeLabel = (date: Date) =>
  date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function EditorHeader({
  autosavedAt,
  draftFull,
  pending,
  canPublish,
  editing = false,
  onPreview,
  onSaveDraft,
  onPublish,
  onSubmitReview,
  onSchedule,
  onCancel,
  onClear,
}: Props) {
  const [publishMenuOpen, setPublishMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  return (
    <header className="studio-header">
      <div className="studio-actionbar">
        <nav className="studio-breadcrumb" aria-label="Breadcrumb">
          <Link href="/profile/submissions">Articles</Link>
          <span aria-hidden="true">/</span>
          <span>{editing ? "Edit Article" : "Create New Article"}</span>
          <span className={`studio-save-state${draftFull ? " is-warning" : ""}`} role="status">
            <span className="studio-save-dot" aria-hidden="true" />
            {pending
              ? "Saving to server…"
              : draftFull
                ? "Browser storage is full"
                : autosavedAt
                  ? `Autosaved in browser · ${timeLabel(autosavedAt)}`
                  : "Changes save automatically"}
          </span>
        </nav>
        <div className="studio-action-buttons">
          <button type="button" className="studio-button studio-preview" onClick={onPreview}>
            Preview
          </button>
          <button
            type="button"
            className="studio-button studio-save-draft"
            onClick={onSaveDraft}
            disabled={pending}
          >
            {pending ? "Saving…" : "Save Draft"}
          </button>
          <div className="studio-publish-split">
            <button
              type="button"
              className="studio-button studio-publish"
              onClick={canPublish ? onPublish : onSubmitReview}
              disabled={pending}
            >
              {canPublish ? "Publish" : "Submit for review"}
            </button>
            <button
              type="button"
              className="studio-button studio-publish-menu"
              aria-label="More publishing options"
              aria-expanded={publishMenuOpen}
              onClick={() => setPublishMenuOpen((open) => !open)}
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="m3.5 6 4.5 4 4.5-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {publishMenuOpen && (
              <div className="studio-action-menu">
                <button type="button" onClick={() => { setPublishMenuOpen(false); onSchedule(); }}>
                  Schedule publish
                </button>
                {canPublish && (
                  <button type="button" onClick={() => { setPublishMenuOpen(false); onSubmitReview(); }}>
                    Submit for review
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="studio-more-wrap">
            <button
              type="button"
              className="studio-more"
              aria-label="More article actions"
              aria-expanded={moreMenuOpen}
              onClick={() => setMoreMenuOpen((open) => !open)}
            >
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <circle cx="4" cy="10" r="1.4" fill="currentColor" />
                <circle cx="10" cy="10" r="1.4" fill="currentColor" />
                <circle cx="16" cy="10" r="1.4" fill="currentColor" />
              </svg>
            </button>
            {moreMenuOpen && (
              <div className="studio-action-menu studio-more-menu">
                <button type="button" onClick={() => { setMoreMenuOpen(false); onCancel(); }}>Cancel</button>
                <button type="button" onClick={() => { setMoreMenuOpen(false); onClear(); }}>Clear article</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
