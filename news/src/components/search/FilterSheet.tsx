"use client";

// Mobile filter presentation: a "Filters" button that opens a bottom-sheet
// modal containing the same filter form as the desktop sidebar. The sticky
// footer applies via the form attribute (native submit) or resets to a bare
// query URL.
import { useEffect, useRef, useState } from "react";

export default function FilterSheet({
  count,
  formId,
  resetHref,
  children,
}: {
  count: number;
  formId: string;
  resetHref: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="srch-sheet-wrap">
      <button
        type="button"
        className="srch-filters-btn"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path
            d="M4 6h16M7 12h10m-7 6h4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        Filters{count > 0 ? ` (${count})` : ""}
      </button>
      {open && (
        <div className="srch-sheet">
          <button
            type="button"
            className="srch-sheet-scrim"
            aria-label="Close filters"
            tabIndex={-1}
            onClick={() => setOpen(false)}
          />
          <div className="srch-sheet-panel" role="dialog" aria-modal="true" aria-label="Search filters">
            <div className="srch-sheet-head">
              <h2>Filters</h2>
              <button
                ref={closeRef}
                type="button"
                className="srch-sheet-close"
                aria-label="Close filters"
                onClick={() => setOpen(false)}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="srch-sheet-body">{children}</div>
            <div className="srch-sheet-foot">
              <a className="srch-f-reset" href={resetHref} onClick={() => setOpen(false)}>
                Reset filters
              </a>
              <button type="submit" form={formId} className="button">
                Apply filters
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
