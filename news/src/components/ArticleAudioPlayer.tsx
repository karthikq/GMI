"use client";

// Article narration player — fetches its manifest from /api/audio/[slug]
// (which does the entitlement check server-side) and only then loads the
// signed stream URL. Playback position is checkpointed to the account so
// the dashboard can offer "continue listening".
import { useCallback, useEffect, useRef, useState } from "react";

type Manifest = {
  status: "pending" | "processing" | "ready" | "failed" | "none";
  url?: string;
  durationSec?: number;
  stale?: boolean;
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

const fmt = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};

export default function ArticleAudioPlayer({ slug }: { slug: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [mini, setMini] = useState(false);
  const lastCheckpoint = useRef(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/audio/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? "Audio unavailable.");
        }
        return res.json() as Promise<Manifest>;
      })
      .then((data) => {
        if (!cancelled) setManifest(data);
      })
      .catch((error) => {
        if (!cancelled) setManifestError(error instanceof Error ? error.message : "Audio unavailable.");
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const checkpoint = useCallback(() => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(el.currentTime)) return;
    const now = Date.now();
    if (now - lastCheckpoint.current < 10_000) return;
    lastCheckpoint.current = now;
    fetch(`/api/audio/${encodeURIComponent(slug)}/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ positionSec: el.currentTime, durationSec: el.duration || 0 }),
    }).catch(() => {});
  }, [slug]);

  const ensureAudio = () => {
    if (!audioRef.current && manifest?.url) {
      audioRef.current = new Audio(manifest.url);
      const el = audioRef.current;
      el.addEventListener("timeupdate", () => {
        setPosition(el.currentTime);
        checkpoint();
      });
      el.addEventListener("loadedmetadata", () => setDuration(el.duration));
      el.addEventListener("durationchange", () => setDuration(el.duration));
      el.addEventListener("ended", () => {
        setPlaying(false);
        lastCheckpoint.current = 0;
        checkpoint();
      });
      el.addEventListener("waiting", () => setLoading(true));
      el.addEventListener("playing", () => setLoading(false));
      el.addEventListener("pause", () => setPlaying(false));
      el.addEventListener("play", () => setPlaying(true));
    }
    return audioRef.current;
  };

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const toggle = () => {
    const el = ensureAudio();
    if (!el) return;
    if (el.paused) void el.play();
    else {
      el.pause();
      checkpoint();
    }
  };

  const seekBy = (delta: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min((el.duration || 0) - 0.1, el.currentTime + delta));
  };

  const seekTo = (value: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = value;
  };

  if (manifestError) {
    return (
      <div className="audio-player audio-error" role="status">
        <p>{manifestError}</p>
      </div>
    );
  }
  if (!manifest) {
    return <div className="audio-player audio-loading" aria-busy="true" />;
  }
  if (manifest.status === "none") return null;
  if (manifest.status === "pending" || manifest.status === "processing") {
    return (
      <div className="audio-player" role="status">
        <span className="audio-badge">Premium Plus</span>
        <p className="audio-note">Narration is being prepared — check back shortly.</p>
      </div>
    );
  }
  if (manifest.status === "failed" || !manifest.url) {
    return (
      <div className="audio-player audio-error" role="status">
        <p>Narration couldn&apos;t be generated for this story.</p>
      </div>
    );
  }

  return (
    <div className={`audio-player${mini ? " mini" : ""}`} role="group" aria-label="Article audio">
      <div className="audio-head">
        <span className="audio-badge">Premium Plus</span>
        <span className="audio-label">Listen to this story</span>
        {manifest.stale && <span className="audio-note">Updated version coming</span>}
        <button
          type="button"
          className="audio-mini-toggle"
          onClick={() => setMini((value) => !value)}
          aria-label={mini ? "Expand player" : "Minimise player"}
        >
          {mini ? "▴" : "▾"}
        </button>
      </div>
      <div className="audio-controls">
        <button type="button" className="audio-btn" onClick={() => seekBy(-15)} aria-label="Back 15 seconds">
          ↺15
        </button>
        <button type="button" className="audio-btn audio-play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          {loading ? "…" : playing ? "❚❚" : "▶"}
        </button>
        <button type="button" className="audio-btn" onClick={() => seekBy(15)} aria-label="Forward 15 seconds">
          15↻
        </button>
        <span className="audio-time" aria-live="off">
          {fmt(position)} / {fmt(duration || manifest.durationSec || 0)}
        </span>
      </div>
      <input
        type="range"
        className="audio-seek"
        min={0}
        max={duration || manifest.durationSec || 0}
        step={0.5}
        value={position}
        onChange={(event) => seekTo(Number(event.target.value))}
        aria-label="Seek"
      />
      {!mini && (
        <div className="audio-extras">
          <label className="audio-speed">
            Speed
            <select
              value={speed}
              onChange={(event) => {
                const value = Number(event.target.value);
                setSpeed(value);
                if (audioRef.current) audioRef.current.playbackRate = value;
              }}
            >
              {SPEEDS.map((option) => (
                <option key={option} value={option}>
                  {option}×
                </option>
              ))}
            </select>
          </label>
          <label className="audio-volume">
            Volume
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(event) => {
                const value = Number(event.target.value);
                setVolume(value);
                if (audioRef.current) audioRef.current.volume = value;
              }}
            />
          </label>
        </div>
      )}
      <p className="audio-disclosure">AI-generated narration · may not reflect late edits</p>
    </div>
  );
}
