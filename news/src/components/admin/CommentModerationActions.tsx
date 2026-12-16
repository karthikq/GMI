"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CommentModerationActions({
  commentId,
  status,
}: {
  commentId: string;
  status: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function moderate(nextStatus: "approved" | "rejected") {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/admin/comments/${commentId}/moderate`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await response.json().catch(() => ({}));
    setBusy(false);
    if (response.ok) router.refresh();
    else setError(data.error ?? "Could not update comment.");
  }

  if (status !== "pending") return null;
  return (
    <div className="comment-admin-actions">
      <button type="button" disabled={busy} onClick={() => void moderate("approved")}>Approve</button>
      <button type="button" disabled={busy} onClick={() => void moderate("rejected")}>Reject</button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
