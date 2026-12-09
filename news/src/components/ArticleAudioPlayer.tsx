"use client";

// Article narration player — a compact "Listen to this article" row that
// expands into full controls on first play and collapses again without
// stopping playback. The manifest endpoint does the entitlement check
// server-side and hands back a short-lived signed stream URL; position is
// checkpointed to the account for "continue listening".
import { useCallback, useEffect, useRef, useState } from "react";
import { HeadphonesIcon } from "./AudioIcons";

type Manifest = {
  status: "pending" | "processing" | "ready" | "failed" | "none";
  url?: string;
  durationSec?: number;
  stale?: boolean;
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SPEED_KEY = "article-audio-speed";

// One narration at a time: every live <audio> registers here and starting
// playback pauses the rest — the story page mounts a single player, but
// dashboard/listen-later surfaces can place several on one page.
const liveAudio = new Set<HTMLAudioElement>();
const solo = (el: HTMLAudioElement) => {
  for (const other of liveAudio) {
    if (other !== el) other.pause();
  }
};

const fmt = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};

const readStoredSpeed = () => {
  try {
    const value = Number(window.localStorage.getItem(SPEED_KEY));
    return SPEEDS.includes(value) ? value : 1;
  } catch {
    return 1;
  }
};

export default function ArticleAudioPlayer({ slug }: { slug: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [volumeSupported, setVolumeSupported] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const lastCheckpoint = useRef(0);
  const audioSupported = typeof Audio !== "undefined";

  // Preferred speed is a local choice, not account state — hydrate one tick
  // after mount so SSR markup stays stable and the element (if any) follows.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const stored = readStoredSpeed();
      setSpeed(stored);
      if (audioRef.current) audioRef.current.playbackRate = stored;
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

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

  // Navigating between stories reuses this component — dispose of the
  // previous narration entirely when the slug changes (and on unmount).
  useEffect(() => {
    return () => {
      const el = audioRef.current;
      if (el) {
        el.pause();
        liveAudio.delete(el);
        audioRef.current = null;
      }
      setManifest(null);
      setManifestError(null);
      setPlayError(null);
      setPlaying(false);
      setLoading(false);
      setPosition(0);
      setDuration(0);
      setExpanded(false);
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
    if (!audioRef.current && manifest?.url && audioSupported) {
      const el = new Audio(manifest.url);
      audioRef.current = el;
      liveAudio.add(el);
      el.playbackRate = speed;
      // iOS ignores programmatic volume — probe once and hide the slider.
      try {
        el.volume = 0.5;
        setVolumeSupported(el.volume === 0.5);
      } catch {
        setVolumeSupported(false);
      }
      el.volume = volume;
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
      el.addEventListener("canplay", () => setLoading(false));
      el.addEventListener("pause", () => setPlaying(false));
      el.addEventListener("play", () => {
        solo(el);
        setPlaying(true);
      });
      el.addEventListener("error", () => {
        setLoading(false);
        setPlaying(false);
        setPlayError("This narration couldn't be loaded — try again later.");
      });
    }
    return audioRef.current;
  };

  const toggle = () => {
    const el = ensureAudio();
    if (!el) return;
    if (el.paused) {
      setPlayError(null);
      setExpanded(true);
      setLoading(true);
      el.play().catch(() => {
        setLoading(false);
        setPlaying(false);
        setPlayError("Playback was blocked — press play again.");
      });
    } else {
      el.pause();
      checkpoint();
    }
  };

  const seekBy = (delta: number) => {
    const el = audioRef.current;
    if (!el) return;
    try {
      el.currentTime = Math.max(0, Math.min((el.duration || 0) - 0.1, el.currentTime + delta));
    } catch {
      // Metadata not loaded yet — the next seek works once it is.
    }
  };

  const seekTo = (value: number) => {
    const el = audioRef.current;
    if (!el) return;
    try {
      el.currentTime = value;
    } catch {
      // Same pre-metadata case as seekBy.
    }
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
        <div className="audio-row">
          <span className="audio-fab is-locked" aria-hidden="true">
            <HeadphonesIcon className="audio-fab-icon" />
          </span>
          <div className="audio-row-text">
            <span className="audio-label">Listen to this article</span>
            <span className="audio-sub">Narration is being prepared — check back shortly.</span>
          </div>
          <span className="audio-badge">Premium Plus</span>
        </div>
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
  if (!audioSupported) {
    return (
      <div className="audio-player audio-error" role="status">
        <p>This browser doesn&apos;t support audio playback.</p>
      </div>
    );
  }

  const total = duration || manifest.durationSec || 0;
  const started = playing || position > 0 || duration > 0;

  return (
    <div className="audio-player" role="group" aria-label="Article audio">
      <div className="audio-row">
        <button
          type="button"
          className="audio-fab"
          onClick={toggle}
          aria-label={playing ? "Pause narration" : "Listen to this article"}
        >
          {loading ? <span className="audio-spin" aria-hidden="true" /> : playing ? "❚❚" : "▶"}
        </button>
        <div className="audio-row-text">
          <span className="audio-label">Listen to this article</span>
          <span className="audio-sub">
            <HeadphonesIcon className="audio-sub-icon" />
            {started
              ? `${fmt(position)} / ${fmt(total)}`
              : total
                ? `~${fmt(total)}`
                : "AI-generated narration"}
          </span>
        </div>
        <span className="audio-badge">Premium Plus</span>
        <button
          type="button"
          className="audio-mini-toggle"
          onClick={() => {
            if (!expanded) ensureAudio(); // metadata loads now, so seek works pre-play
            setExpanded((value) => !value);
          }}
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse player" : "Expand player"}
        >
          {expanded ? "▴" : "▾"}
        </button>
      </div>
      {expanded && (
        <div className="audio-body">
          <input
            type="range"
            className="audio-seek"
            min={0}
            max={total || 0}
            step={0.5}
            value={Math.min(position, total || 0)}
            onChange={(event) => seekTo(Number(event.target.value))}
            disabled={!total}
            aria-label="Seek through narration"
            aria-valuetext={`${fmt(position)} of ${fmt(total)}`}
          />
          <div className="audio-extras">
            <button
              type="button"
              className="audio-btn"
              onClick={() => seekBy(-10)}
              aria-label="Back 10 seconds"
            >
              ↺10
            </button>
            <button
              type="button"
              className="audio-btn"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
            >
              10↻
            </button>
            <label className="audio-speed">
              Speed
              <select
                value={speed}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setSpeed(value);
                  try {
                    window.localStorage.setItem(SPEED_KEY, String(value));
                  } catch {
                    // Private mode — the preference just won't persist.
                  }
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
            {volumeSupported && (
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
            )}
          </div>
          {manifest.stale && (
            <p className="audio-note">The story was edited — a refreshed narration is on its way.</p>
          )}
          {playError && (
            <p className="audio-gen-note error" role="alert">
              {playError}
            </p>
          )}
          <p className="audio-disclosure">AI-generated narration · may not reflect late edits</p>
        </div>
      )}
    </div>
  );
}
