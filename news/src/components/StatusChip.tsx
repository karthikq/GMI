import { STATUS_LABELS, STATUS_TONES, type ReviewStatus } from "@/lib/review";

// Editorial review status badge — label text (never colour alone) plus a tone
// class so pending amber vs approved green read at a glance in both themes.
export default function StatusChip({ status }: { status: ReviewStatus }) {
  return (
    <span className={`status-chip ${STATUS_TONES[status]}`}>
      <span className="status-dot" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}
