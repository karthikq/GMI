"use client";

import { useState } from "react";
import type { Newsletter } from "@/lib/newsletters";
import NewsletterSampleModal from "@/components/NewsletterSampleModal";

export default function NewsletterPreviewButton({
  letter,
  label,
  signedIn,
  premium,
  supportedFormats,
  recommendedFormat,
}: {
  letter: Newsletter;
  label: string;
  signedIn: boolean;
  premium: boolean;
  supportedFormats?: string[];
  recommendedFormat?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="nl-link nl-preview-link"
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && (
        <NewsletterSampleModal
          letter={letter}
          onClose={() => setOpen(false)}
          signedIn={signedIn}
          premium={premium}
          supportedFormats={supportedFormats}
          recommendedFormat={recommendedFormat}
          startInPreview
        />
      )}
    </>
  );
}
