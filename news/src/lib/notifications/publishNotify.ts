// Server-side validation for the "Notify Readers" panel. The client sends a
// notify spec with the article payload; this enforces the editorial role
// gates and drops anything unsafe BEFORE it reaches the article document.
import type { Role } from "../roles";
import { canNotify, canTargetAudience } from "./permissions";
import { AUDIENCE_KINDS, CHANNELS, type AudienceSpec, type Channel, type NotifyOnPublish } from "./types";

export function sanitizeNotifySpec(input: unknown, role: Role | undefined): NotifyOnPublish | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (raw.enabled !== true) return null;
  if (!canNotify(role, "sendDesk") && !canNotify(role, "sendGlobal")) return null;

  const audience = (raw.audience && typeof raw.audience === "object" ? raw.audience : {}) as AudienceSpec;
  if (!AUDIENCE_KINDS.includes(audience.kind)) return null;
  // Desk-scoped audiences for journalists; global needs the sendGlobal role.
  if (!canTargetAudience(role, { ...audience, desks: audience.desks ?? [] })) return null;
  // Restrict desks to what the role may address anyway.
  const spec: AudienceSpec = {
    kind: audience.kind,
    ...(Array.isArray(audience.desks)
      ? { desks: audience.desks.map(String).filter(Boolean).slice(0, 20) }
      : {}),
  };

  const channels = (Array.isArray(raw.channels) ? raw.channels : [])
    .filter((c): c is Channel => (CHANNELS as readonly string[]).includes(String(c)));
  const breaking = raw.breaking === true && canNotify(role, "sendBreaking");

  return {
    enabled: true,
    ...(typeof raw.title === "string" && raw.title.trim()
      ? { title: raw.title.trim().slice(0, 120) }
      : {}),
    ...(typeof raw.body === "string" && raw.body.trim()
      ? { body: raw.body.trim().slice(0, 320) }
      : {}),
    ...(typeof raw.image === "string" && /^https?:\/\//.test(raw.image)
      ? { image: raw.image }
      : {}),
    audience: spec,
    channels: channels.length ? channels : ["IN_APP", "WEB_PUSH"],
    ...(breaking ? { breaking: true } : {}),
  };
}
