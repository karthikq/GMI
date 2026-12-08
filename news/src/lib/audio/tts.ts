// Provider-independent TTS. The admin picks a provider id and voice in the
// audio config; credentials live only in environment variables. Adding a
// provider means adding one entry to `synthesizers` — the job pipeline never
// changes.
//
//   google   Google Cloud Text-to-Speech REST endpoint; needs
//            GOOGLE_TTS_API_KEY. No SDK dependency.
//   custom   Any HTTP endpoint that accepts
//            POST {text, voice, language, speed} and returns audio bytes
//            (or JSON {audioBase64}). Needs AUDIO_TTS_ENDPOINT and
//            optionally AUDIO_TTS_API_KEY (sent as a Bearer token).
import type { AudioConfig, AudioProvider } from "./config";

export type SynthesisResult = {
  audio: Buffer;
  format: "mp3";
  provider: AudioProvider;
  // USD estimate for this request — stored on the audio doc for the admin
  // cost readout. Rates are configurable via env.
  estCostUsd: number;
};

const GOOGLE_NEURAL_VOICE = /wavenet|neural|studio|polyglot|journey|chirp/i;

// Approximate USD-per-million-character rates, overridable per deployment.
const GOOGLE_STD_RATE = Number(process.env.TTS_GOOGLE_STD_RATE) || 4;
const GOOGLE_NEURAL_RATE = Number(process.env.TTS_GOOGLE_NEURAL_RATE) || 16;
const CUSTOM_RATE = Number(process.env.TTS_CUSTOM_RATE) || 4;

const costFor = (provider: AudioProvider, chars: number, voice: string) => {
  const perMillion =
    provider === "google" ? (GOOGLE_NEURAL_VOICE.test(voice) ? GOOGLE_NEURAL_RATE : GOOGLE_STD_RATE) : CUSTOM_RATE;
  return (chars / 1_000_000) * perMillion;
};

async function synthesizeGoogle(text: string, cfg: AudioConfig): Promise<SynthesisResult> {
  const apiKey = process.env.GOOGLE_TTS_API_KEY;
  if (!apiKey) {
    throw new Error("Google TTS isn't configured — set GOOGLE_TTS_API_KEY or switch provider.");
  }
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      input: { text },
      voice: {
        languageCode: cfg.language,
        ...(cfg.voice ? { name: cfg.voice } : {}),
      },
      audioConfig: { audioEncoding: "MP3", speakingRate: cfg.speed },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Google TTS rejected the request (${res.status}): ${detail.slice(0, 200)}`);
  }
  const data = (await res.json()) as { audioContent?: string };
  if (!data.audioContent) throw new Error("Google TTS returned no audio.");
  return {
    audio: Buffer.from(data.audioContent, "base64"),
    format: "mp3",
    provider: "google",
    estCostUsd: costFor("google", text.length, cfg.voice),
  };
}

async function synthesizeCustom(text: string, cfg: AudioConfig): Promise<SynthesisResult> {
  const endpoint = process.env.AUDIO_TTS_ENDPOINT;
  if (!endpoint) {
    throw new Error("Custom TTS isn't configured — set AUDIO_TTS_ENDPOINT.");
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.AUDIO_TTS_API_KEY) {
    headers.Authorization = `Bearer ${process.env.AUDIO_TTS_API_KEY}`;
  }
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      text,
      voice: cfg.voice,
      language: cfg.language,
      speed: cfg.speed,
      format: "mp3",
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`TTS endpoint rejected the request (${res.status}): ${detail.slice(0, 200)}`);
  }
  const contentType = res.headers.get("content-type") ?? "";
  let audio: Buffer;
  if (contentType.includes("json")) {
    const data = (await res.json()) as { audioBase64?: string };
    if (!data.audioBase64) throw new Error("TTS endpoint returned no audio.");
    audio = Buffer.from(data.audioBase64, "base64");
  } else {
    audio = Buffer.from(await res.arrayBuffer());
  }
  if (!audio.length) throw new Error("TTS endpoint returned empty audio.");
  return {
    audio,
    format: "mp3",
    provider: "custom",
    estCostUsd: costFor("custom", text.length, cfg.voice),
  };
}

const synthesizers: Record<AudioProvider, (text: string, cfg: AudioConfig) => Promise<SynthesisResult>> = {
  google: synthesizeGoogle,
  custom: synthesizeCustom,
};

export async function synthesize(text: string, cfg: AudioConfig): Promise<SynthesisResult> {
  return synthesizers[cfg.provider](text, cfg);
}
