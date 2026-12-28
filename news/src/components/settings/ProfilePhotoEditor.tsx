"use client";

import { useCallback, useRef, useState } from "react";
import AvatarImg from "@/components/AvatarImg";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";

const RING_RADIUS = 60;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const MAX_BYTES = 2 * 1024 * 1024;
// Square crop output — plenty for the 112px render while staying small.
const CROP_OUT = 480;

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

type Crop = {
  img: HTMLImageElement;
  src: string;
  zoom: number;
  offset: { x: number; y: number };
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

// Pan offset bounds: the image must always cover the square viewport.
const clampOffset = (offset: { x: number; y: number }, scale: number, w: number, h: number, view: number) => ({
  x: clamp(offset.x, view - w * scale, 0),
  y: clamp(offset.y, view - h * scale, 0),
});

// Profile photo display and editing for the settings form: shows the current
// photo (or initials fallback), offers change/remove/Google-photo actions,
// and opens an inline crop tool before a picked image is handed back via
// `onFile`. Upload progress is rendered by the caller's ring.
export default function ProfilePhotoEditor({
  photo,
  name,
  avatarSeed,
  avatarStyle,
  uploading,
  progress,
  error,
  disabled,
  canUseGoogle,
  canRemove,
  onFile,
  onError,
  onUseGoogle,
  onRemove,
}: {
  photo?: string;
  name: string;
  avatarSeed: string;
  avatarStyle: AvatarStyle;
  uploading: boolean;
  progress: number | null;
  error: string | null;
  disabled: boolean;
  canUseGoogle: boolean;
  canRemove: boolean;
  onFile: (file: File, previewUrl: string) => void;
  onError: (message: string) => void;
  onUseGoogle: () => void;
  onRemove: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  // The crop viewport shrinks on narrow screens, so measure the rendered box
  // instead of trusting a fixed size — a callback ref catches it on mount.
  const [view, setView] = useState(240);
  const cropObserver = useRef<ResizeObserver | null>(null);
  const cropBox = useCallback((el: HTMLDivElement | null) => {
    cropObserver.current?.disconnect();
    if (el) {
      setView(el.clientWidth || 240);
      cropObserver.current = new ResizeObserver(() => setView(el.clientWidth || 240));
      cropObserver.current.observe(el);
    }
  }, []);
  const drag = useRef<{ x: number; y: number; start: { x: number; y: number } } | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > MAX_BYTES) {
      onError("Choose an image under 2 MB.");
      return;
    }
    // A canvas crop would freeze a GIF on its first frame — keep it whole.
    if (file.type === "image/gif") {
      onFile(file, URL.createObjectURL(file));
      return;
    }
    try {
      const src = await readFile(file);
      const img = await loadImage(src);
      const base = 240 / Math.min(img.naturalWidth, img.naturalHeight);
      setCrop({
        img,
        src,
        zoom: 1,
        // Centre the cover-fit image inside the viewport.
        offset: {
          x: (240 - img.naturalWidth * base) / 2,
          y: (240 - img.naturalHeight * base) / 2,
        },
      });
    } catch {
      onError("That image couldn't be read. Try a different file.");
    }
  };

  // Scale that makes the image cover the square viewport, times user zoom.
  const scale = crop ? (view / Math.min(crop.img.naturalWidth, crop.img.naturalHeight)) * crop.zoom : 1;

  const nudge = (dx: number, dy: number) => {
    setCrop((current) =>
      current
        ? {
            ...current,
            offset: clampOffset(
              { x: current.offset.x + dx, y: current.offset.y + dy },
              scale,
              current.img.naturalWidth,
              current.img.naturalHeight,
              view,
            ),
          }
        : current,
    );
  };

  const applyCrop = () => {
    if (!crop) return;
    const canvas = document.createElement("canvas");
    canvas.width = CROP_OUT;
    canvas.height = CROP_OUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const size = view / scale;
    ctx.drawImage(
      crop.img,
      -crop.offset.x / scale,
      -crop.offset.y / scale,
      size,
      size,
      0,
      0,
      CROP_OUT,
      CROP_OUT,
    );
    const type = crop.img.src.startsWith("data:image/png") ? "image/png" : "image/jpeg";
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          onError("The photo couldn't be prepared. Try again.");
          return;
        }
        const ext = type === "image/png" ? "png" : "jpg";
        onFile(new File([blob], `profile-photo.${ext}`, { type }), canvas.toDataURL(type, 0.9));
        setCrop(null);
      },
      type,
      0.9,
    );
  };

  if (crop) {
    return (
      <div className="settings-photo">
        <div className="photo-crop">
          <div
            ref={cropBox}
            className="photo-crop-box"
            role="group"
            aria-label="Adjust photo — drag to reposition, arrow keys to nudge"
            tabIndex={0}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, start: crop.offset };
            }}
            onPointerMove={(e) => {
              const activeDrag = drag.current;
              if (!activeDrag) return;
              const deltaX = e.clientX - activeDrag.x;
              const deltaY = e.clientY - activeDrag.y;
              setCrop((current) =>
                current
                  ? {
                      ...current,
                      offset: clampOffset(
                        {
                          x: activeDrag.start.x + deltaX,
                          y: activeDrag.start.y + deltaY,
                        },
                        scale,
                        current.img.naturalWidth,
                        current.img.naturalHeight,
                        view,
                      ),
                    }
                  : current,
              );
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 16 : 4;
              const moves: Record<string, [number, number]> = {
                ArrowLeft: [step, 0],
                ArrowRight: [-step, 0],
                ArrowUp: [0, step],
                ArrowDown: [0, -step],
              };
              const move = moves[e.key];
              if (move) {
                e.preventDefault();
                nudge(move[0], move[1]);
              }
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={crop.src}
              alt=""
              draggable={false}
              style={{
                transform: `translate3d(${crop.offset.x}px, ${crop.offset.y}px, 0) scale(${scale})`,
              }}
            />
            <div className="photo-crop-ring" aria-hidden="true" />
          </div>
          <label className="photo-crop-zoom">
            Zoom
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={crop.zoom}
              onChange={(e) => {
                const zoom = Number(e.target.value);
                setCrop((current) =>
                  current
                    ? {
                        ...current,
                        zoom,
                        offset: clampOffset(
                          current.offset,
                          (view / Math.min(current.img.naturalWidth, current.img.naturalHeight)) * zoom,
                          current.img.naturalWidth,
                          current.img.naturalHeight,
                          view,
                        ),
                      }
                    : current,
                );
              }}
            />
          </label>
          <div className="photo-crop-actions">
            <button type="button" className="button outline" onClick={() => setCrop(null)}>
              Cancel
            </button>
            <button type="button" className="button" onClick={applyCrop}>
              Use this photo
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="settings-photo">
      <div className={`avatar-upload${uploading ? " is-uploading" : ""}`}>
        <AvatarImg
          src={photo}
          name={name}
          avatarSeed={avatarSeed}
          avatarStyle={avatarStyle}
          className="avatar profile-avatar user-avatar--square"
        />
        {uploading && (
          <>
            <svg className="avatar-ring" viewBox="0 0 128 128" aria-hidden="true">
              <circle className="avatar-ring-track" cx="64" cy="64" r={RING_RADIUS} />
              <circle
                className="avatar-ring-bar"
                cx="64"
                cy="64"
                r={RING_RADIUS}
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH * (1 - Math.max(progress ?? 0, 2) / 100)}
              />
            </svg>
            <span
              className="avatar-progress"
              role="progressbar"
              aria-label="Uploading photo"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress ?? 0}
            >
              {progress ?? 0}%
            </span>
          </>
        )}
      </div>
      <div className="settings-photo-actions">
        {error && (
          <p className="form-note error edit-photo-error" role="alert">
            {error}
          </p>
        )}
        <div className="settings-photo-buttons">
          <button
            type="button"
            className="button outline"
            onClick={() => fileInput.current?.click()}
            disabled={disabled}
          >
            Change photo
          </button>
          {canUseGoogle && (
            <button type="button" className="edit-photo-remove" onClick={onUseGoogle}>
              Use Google photo
            </button>
          )}
          {canRemove && (
            <button type="button" className="edit-photo-remove" onClick={onRemove}>
              Remove photo
            </button>
          )}
        </div>
        <p className="edit-photo-note">JPG, PNG or GIF, up to 2 MB.</p>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
