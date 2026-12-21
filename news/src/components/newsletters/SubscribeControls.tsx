"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { setNewsletter } from "@/app/actions";
import type { Newsletter } from "@/lib/newsletters";
import { CheckIcon, LockIcon } from "./icons";

const ManageSlot = dynamic(() => import("./ManageLetterModal"), { ssr: false });

// Shared subscribe/manage state for every newsletter row and card.
// subscription state lives here; presentation stays with the caller.
export function useLetterSubscription(
  letter: Newsletter,
  subscribed: boolean,
  onChange?: (on: boolean) => void,
) {
  const [on, setOnState] = useState(subscribed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const setOn = (v: boolean) => {
    setOnState(v);
    onChange?.(v);
  };

  const toggle = async () => {
    setBusy(true);
    setError("");
    const result = await setNewsletter(letter.id, !on);
    if ("error" in result) setError(result.error);
    else setOn(!on);
    setBusy(false);
  };

  return { on, setOn, busy, error, toggle };
}

// The right-hand action cell shared by rows/cards:
//   subscribed → green check + Manage
//   free user on a premium letter → Upgrade link
//   guest → Sign in to subscribe
//   otherwise → compact Subscribe button
export function LetterAction({
  letter,
  on,
  setOn,
  busy,
  toggle,
  signedIn,
  premium,
  initialFormat,
  supportedFormats,
  recommendedFormat,
  sendTime,
}: {
  letter: Newsletter;
  on: boolean;
  setOn: (v: boolean) => void;
  busy: boolean;
  toggle: () => Promise<void>;
  signedIn: boolean;
  premium: boolean;
  initialFormat?: string;
  supportedFormats?: string[];
  recommendedFormat?: string;
  sendTime?: string | null;
}) {
  const [managing, setManaging] = useState(false);
  const locked = Boolean(letter.premium) && !premium && !on;

  return (
    <>
      {on ? (
        <div className="nl-status">
          <span className="nl-check" title="Subscribed">
            <CheckIcon />
            Subscribed
          </span>
          <button type="button" className="nl-btn ghost" onClick={() => setManaging(true)}>
            Manage
          </button>
        </div>
      ) : locked ? (
        <Link href={signedIn ? "/subscribe" : "/signin"} className="nl-btn ghost">
          <LockIcon size={11} /> {signedIn ? "Premium" : "Sign in to subscribe"}
        </Link>
      ) : signedIn ? (
        <button type="button" className="nl-btn" onClick={toggle} disabled={busy}>
          {busy ? "Saving…" : "Subscribe"}
        </button>
      ) : (
        <Link href="/signin" className="nl-btn">
          Sign in to subscribe
        </Link>
      )}
      {on && managing && (
        <ManageSlot
          letter={letter}
          onClose={() => setManaging(false)}
          onUnsubscribed={() => setOn(false)}
          signedIn={signedIn}
          premium={premium}
          initialFormat={initialFormat}
          supportedFormats={supportedFormats}
          recommendedFormat={recommendedFormat}
          sendTime={sendTime}
        />
      )}
    </>
  );
}
