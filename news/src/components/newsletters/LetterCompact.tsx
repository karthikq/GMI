"use client";

import type { Newsletter } from "@/lib/newsletters";
import { DeskIcon } from "./icons";
import { LetterAction, useLetterSubscription } from "./SubscribeControls";
import NewsletterPreviewButton from "./NewsletterPreviewButton";
import { PremiumPlusBadge } from "./TierBadge";

// Compact flagship card: icon, serif title, two-line description, cadence
// and the shared subscribe/manage action. No taglines or decorative borders.
export default function LetterCompact({
  letter,
  subscribed,
  signedIn,
  premium,
  premiumPlus,
  initialFormat,
  supportedFormats,
  recommendedFormat,
  sendTime,
  onChange,
}: {
  letter: Newsletter;
  subscribed: boolean;
  signedIn: boolean;
  premium: boolean;
  premiumPlus: boolean;
  initialFormat?: string;
  supportedFormats?: string[];
  recommendedFormat?: string;
  sendTime?: string | null;
  onChange?: (on: boolean) => void;
}) {
  const sub = useLetterSubscription(letter, subscribed, onChange);
  return (
    <article className={`nl-compact${sub.on ? " subscribed" : ""}${letter.tier === "premium_plus" ? " premium-plus" : ""}`}>
      <div className="nl-compact-top">
        <span className="nl-icon">
          <DeskIcon id={letter.id} />
        </span>
        <span className="nl-compact-meta">
          <span className="nl-cadence">{letter.cadence}</span>
          {letter.tier === "premium_plus" && <PremiumPlusBadge />}
        </span>
      </div>
      <h3 className="nl-compact-name">{letter.name}</h3>
      <p className="nl-compact-blurb">{letter.blurb}</p>
      <div className="nl-compact-foot">
        <div className="nl-compact-action">
          <LetterAction
            letter={letter}
            on={sub.on}
            setOn={sub.setOn}
            busy={sub.busy}
            toggle={sub.toggle}
            signedIn={signedIn}
            premium={premium}
            premiumPlus={premiumPlus}
            initialFormat={initialFormat}
            supportedFormats={supportedFormats}
            recommendedFormat={recommendedFormat}
            sendTime={sendTime}
          />
        </div>
        <NewsletterPreviewButton
          letter={letter}
          label="Preview →"
          signedIn={signedIn}
          premium={premium}
          supportedFormats={supportedFormats}
          recommendedFormat={recommendedFormat}
        />
      </div>
      {sub.error && (
        <p className="form-note error" role="status">
          {sub.error}
        </p>
      )}
    </article>
  );
}
