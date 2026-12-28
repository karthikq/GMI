"use client";

import { useState } from "react";
import UserAvatar from "@/components/UserAvatar";
import { AVATAR_STYLES, type AvatarStyle } from "@/lib/generateAvatarSvg";
import "./AvatarStylePicker.css";

export default function AvatarStylePicker({
  name,
  seed,
  style,
  onChange,
}: {
  name: string;
  seed: string;
  style: AvatarStyle;
  onChange: (seed: string, style: AvatarStyle) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function choose(nextStyle: AvatarStyle) {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/users/me/avatar-style", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ style: nextStyle }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not update avatar style.");
      onChange(payload.avatarSeed || seed, payload.avatarStyle || nextStyle);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update avatar style.");
    } finally {
      setPending(false);
    }
  }

  async function shuffle() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/users/me/avatar-style", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ regenerate: true }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not regenerate avatar.");
      onChange(payload.avatarSeed || seed, payload.avatarStyle || style);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not regenerate avatar.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="avatar-style-picker">
      <div className="avatar-style-picker__header">
        <span className="cms-label">Generated avatar style</span>
        <button type="button" className="cms-link-button" disabled={pending} onClick={shuffle}>Shuffle seed</button>
      </div>
      <div className="avatar-style-picker__row" role="radiogroup" aria-label="Avatar style">
        {AVATAR_STYLES.map((option) => (
          <button
            type="button"
            key={option}
            role="radio"
            aria-checked={style === option}
            className={`avatar-style-picker__option${style === option ? " is-selected" : ""}`}
            disabled={pending}
            onClick={() => choose(option)}
          >
            <UserAvatar name={name} avatarSeed={seed} avatarStyle={option} size={52} />
            <span>{option}</span>
          </button>
        ))}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}