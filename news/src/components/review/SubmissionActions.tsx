"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { submitForReviewAction, withdrawSubmissionAction } from "@/app/actions";
import type { ReviewStatus } from "@/lib/review";
import Modal from "@/components/Modal";

export default function SubmissionActions({
  articleId,
  slug,
  status,
  canEdit,
}: {
  articleId: string;
  slug: string;
  status: ReviewStatus;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const resubmit = () =>
    startTransition(async () => {
      setError(null);
      const result = await submitForReviewAction(articleId);
      if ("error" in result) {
        setError(result.error);
      } else {
        router.push(`/profile/submissions/${articleId}/submitted`);
      }
    });

  const withdraw = () =>
    startTransition(async () => {
      setError(null);
      setConfirmWithdraw(false);
      const result = await withdrawSubmissionAction(articleId);
      if ("error" in result) setError(result.error);
      else router.refresh();
    });

  return (
    <div className="sub-actions">
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      {canEdit && (
        <Link className="button small" href={`/article/${slug}/edit`}>
          {status === "draft" ? "Continue editing" : "Edit story"}
        </Link>
      )}

      {(status === "draft" ||
        status === "changes_requested" ||
        status === "rejected" ||
        status === "withdrawn") && (
        <button
          type="button"
          className="button small"
          disabled={pending}
          onClick={() => setConfirmSubmit(true)}
        >
          {status === "draft" ? "Submit for review" : "Resubmit for review"}
        </button>
      )}

      {(status === "pending_review" || status === "under_review") && (
        <>
          <Link className="button small outline" href={`/profile/submissions/${articleId}/preview`}>
            Preview story
          </Link>
          <button
            type="button"
            className="button small outline danger"
            disabled={pending}
            onClick={() => setConfirmWithdraw(true)}
          >
            Withdraw submission
          </button>
        </>
      )}

      {confirmSubmit && (
        <Modal label="Submit for editorial review" onClose={() => setConfirmSubmit(false)}>
          <div className="modal-confirm">
            <h2>Submit story for editorial review?</h2>
            <p>
              Your story will be reviewed by an editor or administrator before it is published.
            </p>
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => setConfirmSubmit(false)}
              >
                Continue editing
              </button>
              <button type="button" className="button" disabled={pending} onClick={resubmit}>
                Submit for review
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmWithdraw && (
        <Modal label="Withdraw submission" onClose={() => setConfirmWithdraw(false)}>
          <div className="modal-confirm">
            <h2>Withdraw this submission?</h2>
            <p>
              The story returns to draft and leaves the review queue. You can edit
              and resubmit it at any time.
            </p>
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => setConfirmWithdraw(false)}
              >
                Keep in review
              </button>
              <button
                type="button"
                className="button danger"
                disabled={pending}
                onClick={withdraw}
              >
                Withdraw submission
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
