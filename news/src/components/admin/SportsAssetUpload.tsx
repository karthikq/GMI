"use client";

import { useState } from "react";

function toWebp(file: File): Promise<Blob> {
  return createImageBitmap(file).then((bitmap) => {
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      throw new Error("Image conversion is not available in this browser.");
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => blob ? resolve(blob) : reject(new Error("The image could not be converted to WebP.")),
        "image/webp",
        0.84,
      );
    });
  });
}

export default function SportsAssetUpload({
  assetKey,
  onUploaded,
}: {
  assetKey: string;
  onUploaded: (url: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const image = await toWebp(file);
      if (image.size > 1_500_000) {
        throw new Error("Choose a smaller image (maximum 1.5 MB after WebP conversion).");
      }
      const form = new FormData();
      form.append("image", image, `${assetKey}.webp`);
      const response = await fetch(`/api/admin/sports/assets/${assetKey}`, {
        method: "POST",
        body: form,
      });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        throw new Error(data.error ?? "The background image could not be saved.");
      }
      onUploaded(data.url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The background image could not be uploaded.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="sports-asset-upload">
      <label className="button outline small">
        {busy ? "Uploading…" : "Upload / replace"}
        <input
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      {error && <span className="form-note error" role="alert">{error}</span>}
    </span>
  );
}
