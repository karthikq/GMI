// Article-audio configuration — a single settings document (`_id: "audio"`)
// the admin Premium Plus module edits. Provider credentials never live here:
// those are environment variables; the doc only picks which provider and
// voice the TTS adapter asks for.
import { collections, connect } from "../db";

export const AUDIO_PROVIDERS = ["google", "custom", "kokoro"] as const;
export type AudioProvider = (typeof AUDIO_PROVIDERS)[number];
export const isAudioProvider = (value: unknown): value is AudioProvider =>
  (AUDIO_PROVIDERS as readonly string[]).includes(String(value));

export type AudioConfig = {
  // Master switch for the pipeline (separate from the site-wide
  // "article-audio" feature flag, which governs reader access).
  enabled: boolean;
  provider: AudioProvider;
  voice: string;
  language: string;
  // Provider speaking-rate multiplier, clamped to a sane band.
  speed: number;
  // Generate automatically when a story is approved for publication.
  autoGenerate: boolean;
  // Monthly synthesis budget in characters — 0 means no cap.
  monthlyCharBudget: number;
};

export const DEFAULT_AUDIO_CONFIG: AudioConfig = {
  enabled: false,
  provider: "google",
  voice: "",
  language: "en-IN",
  speed: 1,
  autoGenerate: false,
  monthlyCharBudget: 0,
};

const clampSpeed = (value: unknown) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.min(Math.max(n, 0.25), 4);
};

export async function getAudioConfig(): Promise<AudioConfig> {
  await connect();
  const doc = await collections.settings.findOne({ _id: "audio" });
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(doc?.value ?? "{}") as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  return {
    enabled: Boolean(parsed.enabled),
    provider: isAudioProvider(parsed.provider) ? parsed.provider : "google",
    voice: String(parsed.voice ?? "").slice(0, 80),
    language: String(parsed.language ?? "en-IN").slice(0, 16) || "en-IN",
    speed: clampSpeed(parsed.speed),
    autoGenerate: Boolean(parsed.autoGenerate),
    monthlyCharBudget: Math.max(0, Math.floor(Number(parsed.monthlyCharBudget) || 0)),
  };
}

export async function setAudioConfig(input: Partial<AudioConfig>): Promise<AudioConfig> {
  const current = await getAudioConfig();
  const next: AudioConfig = {
    enabled: input.enabled === undefined ? current.enabled : Boolean(input.enabled),
    provider: isAudioProvider(input.provider) ? input.provider : current.provider,
    voice: input.voice === undefined ? current.voice : String(input.voice).slice(0, 80),
    language:
      input.language === undefined
        ? current.language
        : String(input.language).slice(0, 16) || current.language,
    speed: input.speed === undefined ? current.speed : clampSpeed(input.speed),
    autoGenerate:
      input.autoGenerate === undefined ? current.autoGenerate : Boolean(input.autoGenerate),
    monthlyCharBudget:
      input.monthlyCharBudget === undefined
        ? current.monthlyCharBudget
        : Math.max(0, Math.floor(Number(input.monthlyCharBudget) || 0)),
  };
  await collections.settings.updateOne(
    { _id: "audio" },
    {
      $set: {
        value: JSON.stringify({ ...next, updatedAt: new Date().toISOString() }),
      },
    },
    { upsert: true },
  );
  return next;
}

// Characters synthesised so far this calendar month — the budget check and
// the admin cost readout share this rollup.
export async function monthlyCharUsage(now = new Date()): Promise<number> {
  await connect();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const rows = await collections.articleAudio
    .aggregate<{ _id: null; chars: number }>([
      { $match: { generatedAt: { $gte: monthStart } } },
      { $group: { _id: null, chars: { $sum: "$chars" } } },
    ])
    .toArray();
  return rows[0]?.chars ?? 0;
}
