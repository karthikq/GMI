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
//   kokoro   Kokoro-82M running locally via kokoro-js on ONNX Runtime —
//            free, offline, no key or quota. The q8 weights (~90MB)
//            download from Hugging Face on first synthesis only.
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs/promises";
import type { AudioConfig, AudioProvider } from "./config";

export type SynthesisResult = {
  audio: Buffer;
  format: "mp3" | "wav";
  provider: AudioProvider;
  // Real audio length when the provider can report it (Kokoro emits raw
  // PCM, so its duration is exact); mp3 providers leave it undefined and
  // the job falls back to a character-count estimate.
  durationSec?: number;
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

// The pipeline keeps one lazy singleton — loading the model and weights is
// the expensive part, so a pending promise is shared across jobs. Loaded
// through createRequire so kokoro-js resolves its CJS build: its Node voice
// lookup keys off the real package __dirname.
type KokoroSplitter = {
  push: (...texts: string[]) => void;
  close: () => void;
};
type KokoroHandle = {
  voices: Record<string, unknown>;
  stream: (
    text: string | KokoroSplitter,
    opts: { voice: string; speed: number },
  ) => AsyncGenerator<{ audio: { audio: Float32Array; sampling_rate: number } }>;
};
type KokoroModule = { tts: KokoroHandle; Splitter: new () => KokoroSplitter };
const projectRequire = createRequire(path.join(process.cwd(), "package.json"));
let kokoroPromise: Promise<KokoroModule> | null = null;
const getKokoro = (): Promise<KokoroModule> =>
  (kokoroPromise ??= Promise.resolve().then(async () => {
    const { KokoroTTS, TextSplitterStream } = projectRequire("kokoro-js") as typeof import("kokoro-js");
    const tts = (await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
      dtype: "q8",
    })) as unknown as KokoroHandle;
    return { tts, Splitter: TextSplitterStream as unknown as new () => KokoroSplitter };
  }));

// On Node, kokoro-js reads voices from <pkg>/voices/<voice>.bin with no
// remote fallback — fetch the small speaker file on first use.
async function ensureKokoroVoice(voice: string) {
  const dir = path.join(path.dirname(projectRequire.resolve("kokoro-js")), "..", "voices");
  const file = path.join(dir, `${voice}.bin`);
  try {
    await fs.access(file);
    return;
  } catch {
    // Missing — download below.
  }
  const res = await fetch(
    `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/${voice}.bin`,
  );
  if (!res.ok) throw new Error(`Couldn't download Kokoro voice "${voice}" (${res.status}).`);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, Buffer.from(await res.arrayBuffer()));
}

// PCM float32 → RIFF/WAV (mono, 16-bit). Kokoro emits 24kHz mono.
function pcmToWav(pcm: Float32Array, sampleRate: number): Buffer {
  const dataBytes = pcm.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < pcm.length; i += 1) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    buf.writeInt16LE(s < 0 ? s * 0x8000 : s * 0x7fff, 44 + i * 2);
  }
  return buf;
}

async function synthesizeKokoro(text: string, cfg: AudioConfig): Promise<SynthesisResult> {
  const { tts, Splitter } = await getKokoro();
  const voice = cfg.voice || "af_heart";
  if (!(voice in tts.voices)) {
    throw new Error(
      `Unknown Kokoro voice "${voice}" — try af_heart, af_bella, af_nova, am_adam, am_michael, bf_emma, bm_george.`,
    );
  }
  await ensureKokoroVoice(voice);
  // kokoro's stream() never closes a splitter it built itself — pass a
  // pre-closed one so iteration actually terminates after the last chunk.
  const splitter = new Splitter();
  splitter.push(text);
  splitter.close();
  const pieces: Float32Array[] = [];
  let sampleRate = 0;
  for await (const { audio } of tts.stream(splitter, { voice, speed: cfg.speed })) {
    pieces.push(audio.audio);
    sampleRate = audio.sampling_rate;
  }
  const total = pieces.reduce((n, p) => n + p.length, 0);
  if (!total) throw new Error("Kokoro returned no audio.");
  const pcm = new Float32Array(total);
  let offset = 0;
  for (const p of pieces) {
    pcm.set(p, offset);
    offset += p.length;
  }
  const rate = sampleRate || 24000;
  return {
    audio: pcmToWav(pcm, rate),
    format: "wav",
    provider: "kokoro",
    durationSec: Math.round(pcm.length / rate),
    estCostUsd: 0,
  };
}

const synthesizers: Record<AudioProvider, (text: string, cfg: AudioConfig) => Promise<SynthesisResult>> = {
  google: synthesizeGoogle,
  custom: synthesizeCustom,
  kokoro: synthesizeKokoro,
};

export async function synthesize(text: string, cfg: AudioConfig): Promise<SynthesisResult> {
  return synthesizers[cfg.provider](text, cfg);
}
