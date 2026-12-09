"use client";

// Editorial narration control — visible on the story page for editors and
// admins. Posts to the rate-limited generate endpoint; the actual synthesis
// runs on the durable job queue.
import { useState } from "react";

type Props = { slug: string };

export default function AudioGenerateButton({ slug }: Props) {
  const [state, setState] = useState<"idle" | "busy" | "queued" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  const request = async (force: boolean) => {
    setState("busy");
    setMessage(null);
    try {
      const res = await fetch(`/api/audio/${encodeURIComponent(slug)}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; status?: string };
      if (!res.ok) throw new Error(data.error ?? "Request failed.");
      setState("queued");
      setMessage(data.status === "ready" ? "Narration is already up to date." : "Narration queued.");
    } catch (error) {
      setState("error");
      setMessage(error instanceof Error ? error.message : "Request failed.");
    }
  };

  return (
    <div className="audio-gen">
      <button type="button" className="button ghost" disabled={state === "busy"} onClick={() => request(false)}>
        {state === "busy" ? "Queueing…" : "Generate audio"}
      </button>
      <button type="button" className="button ghost" disabled={state === "busy"} onClick={() => request(true)}>
        Regenerate
      </button>
      {message && (
        <p className={`audio-gen-note${state === "error" ? " error" : ""}`} role="status">
          {message}
        </p>
      )}
    </div>
  );
}
