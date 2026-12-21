"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  approveSubmissionAction,
  assignReviewerAction,
  publishNowAction,
  rejectSubmissionAction,
  requestChangesAction,
  saveReviewChecklistAction,
  startReviewAction,
} from "@/app/actions";
import type { ReviewStatus } from "@/lib/review";
import Modal from "@/components/Modal";

type ChecklistRow = { id: string; label: string; required: boolean; checked: boolean };

export default function ReviewPanel({
  articleId,
  status,
  statusLabel,
  revision,
  reviewerName,
  scheduledFor,
  isAdmin,
  checklist,
  reviewers,
}: {
  articleId: string;
  status: ReviewStatus;
  statusLabel: string;
  revision: number;
  reviewerName?: string;
  scheduledFor?: string;
  isAdmin: boolean;
  checklist: ChecklistRow[];
  reviewers: { id: string; name: string; role: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [items, setItems] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(checklist.map((row) => [row.id, row.checked])),
  );
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
  const [publishAt, setPublishAt] = useState("");
  const [feedback, setFeedback] = useState("");
  const [reason, setReason] = useState("");

  const inQueue =
    status === "pending_review" || status === "under_review";
  const requiredMissing = checklist.filter(
    (row) => row.required && !items[row.id],
  );

  const run = (fn: () => Promise<{ ok: true } | { error: string }>, done?: string) =>
    startTransition(async () => {
      setError(null);
      setNote(null);
      const result = await fn();
      if ("error" in result) {
        setError(result.error);
      } else {
        if (done) setNote(done);
        router.refresh();
      }
    });

  const toggleItem = (id: string, checked: boolean) => {
    const next = { ...items, [id]: checked };
    setItems(next);
    run(() => saveReviewChecklistAction(articleId, next));
  };

  const approve = () =>
    run(
      () => approveSubmissionAction(articleId, publishAt || undefined),
      publishAt ? "Approved — scheduled for publication." : "Approved and published.",
    );

  return (
    <div className="side-block review-panel">
      <div className="review-panel-head">
        <h2 className="sub-h">Editorial review</h2>
        <span className="muted">
          {statusLabel}
          {revision ? ` · Rev ${revision}` : ""}
        </span>
      </div>

      {error ? (
        <p className="form-error" role="alert">
          {error}{" "}
          <button type="button" className="linklike" onClick={() => router.refresh()}>
            Refresh
          </button>
        </p>
      ) : null}
      {note ? (
        <p className="cms-note" role="status">
          {note}
        </p>
      ) : null}

      <p className="muted small">
        Reviewer: {reviewerName ?? "Unassigned"}
      </p>

      {isAdmin && (
        <label className="field">
          <span>Assign reviewer</span>
          <select
            defaultValue=""
            disabled={pending}
            onChange={(e) =>
              run(
                () => assignReviewerAction(articleId, e.target.value || null),
                "Reviewer assigned.",
              )
            }
          >
            <option value="">Unassigned</option>
            {reviewers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.role})
              </option>
            ))}
          </select>
        </label>
      )}

      {status === "pending_review" && (
        <button
          type="button"
          className="button small"
          disabled={pending}
          onClick={() => run(() => startReviewAction(articleId), "Review started.")}
        >
          Start review
        </button>
      )}

      {inQueue && (
        <fieldset className="checklist" disabled={pending}>
          <legend>Review checklist</legend>
          {checklist.map((row) => (
            <label key={row.id} className="check-row">
              <input
                type="checkbox"
                checked={items[row.id] ?? false}
                onChange={(e) => toggleItem(row.id, e.target.checked)}
              />
              <span>
                {row.label}
                {row.required && <em className="req"> required</em>}
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {inQueue && (
        <div className="review-actions">
          <button
            type="button"
            className="button"
            disabled={pending || requiredMissing.length > 0}
            title={
              requiredMissing.length
                ? `Tick required items first (${requiredMissing.length} left)`
                : undefined
            }
            onClick={() => setConfirmApprove(true)}
          >
            Approve &amp; publish
          </button>

          <label className="field">
            <span>Request changes — feedback to the author</span>
            <textarea
              rows={3}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="What needs fixing before this can run?"
            />
          </label>
          <button
            type="button"
            className="button small outline"
            disabled={pending || feedback.trim().length < 5}
            onClick={() =>
              run(
                () => requestChangesAction(articleId, feedback.trim()),
                "Sent back for changes.",
              )
            }
          >
            Request changes
          </button>

          <label className="field">
            <span>Reject — reason</span>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why can't this story run?"
            />
          </label>
          <button
            type="button"
            className="button small danger outline"
            disabled={pending || reason.trim().length < 5}
            onClick={() => setConfirmReject(true)}
          >
            Reject story
          </button>
        </div>
      )}

      {isAdmin && (status === "approved" || status === "scheduled") && (
        <button
          type="button"
          className="button small"
          disabled={pending}
          onClick={() => run(() => publishNowAction(articleId), "Published.")}
        >
          Publish now
        </button>
      )}

      {scheduledFor && status === "scheduled" && (
        <p className="muted small">
          Scheduled for {new Date(scheduledFor).toLocaleString("en-GB")}
        </p>
      )}

      {confirmApprove && (
        <Modal
          label="Approve story"
          onClose={() => setConfirmApprove(false)}
          panelClassName="approve-publish-modal"
        >
          <div className="modal-confirm approve-publish-confirm">
            <h2>Approve and publish?</h2>
            <p>
              Revision {revision || "—"} becomes the live story. Leave the date
              empty to publish immediately, or pick a future time to schedule it.
            </p>
            <label className="field">
              <span>Publish at (optional)</span>
              <input
                type="datetime-local"
                value={publishAt}
                onChange={(e) => setPublishAt(e.target.value)}
              />
            </label>
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => setConfirmApprove(false)}
              >
                Keep reviewing
              </button>
              <button
                type="button"
                className="button"
                disabled={pending}
                onClick={() => {
                  setConfirmApprove(false);
                  approve();
                }}
              >
                {publishAt ? "Approve & schedule" : "Approve & publish"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmReject && (
        <Modal label="Reject story" onClose={() => setConfirmReject(false)}>
          <div className="modal-confirm">
            <h2>Reject this story?</h2>
            <p>The author is notified with your reason. This can be revised and resubmitted later.</p>
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => setConfirmReject(false)}
              >
                Keep reviewing
              </button>
              <button
                type="button"
                className="button danger"
                disabled={pending}
                onClick={() => {
                  setConfirmReject(false);
                  run(
                    () => rejectSubmissionAction(articleId, reason.trim()),
                    "Story rejected.",
                  );
                }}
              >
                Reject story
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
