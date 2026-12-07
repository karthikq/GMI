// Editorial approval workflow — the pure core. Statuses, transitions,
// permissions and checklist rules live here with no database access so the
// whole state machine is unit-testable; reviewService.ts applies the
// decisions against MongoDB.
// Explicit .ts extension so the test suite (node --test) can import this
// module directly under Node's type stripping.
import { isEditorial, type Role } from "./roles.ts";

// Review lifecycle stored on articles.review.status. Publication timing stays
// governed by articles.publishedAt — a story only becomes publicly visible
// when BOTH its review status allows it AND publishedAt has passed. Articles
// written before the workflow existed carry no review block; they are treated
// as "published" (see normalizeStatus).
export const REVIEW_STATUSES = [
  "draft",
  "pending_review",
  "under_review",
  "changes_requested",
  "rejected",
  "approved",
  "scheduled",
  "published",
  "withdrawn",
] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export function isReviewStatus(value: unknown): value is ReviewStatus {
  return (REVIEW_STATUSES as readonly string[]).includes(String(value));
}

// Articles saved before the workflow shipped have no review block. Anything
// with a past publishedAt counts as published; a future one counts as the
// legacy scheduled state.
export function normalizeStatus(article: {
  publishedAt?: Date | null;
  review?: { status?: string } | null;
}): ReviewStatus {
  const status = article.review?.status;
  if (isReviewStatus(status)) return status;
  if (article.publishedAt && article.publishedAt.getTime() > Date.now()) return "scheduled";
  return "published";
}

// Statuses where the author may keep editing the story.
export const EDITABLE_STATUSES: readonly ReviewStatus[] = [
  "draft",
  "changes_requested",
  "withdrawn",
  "rejected",
];

// Statuses counted as "in the approval queue".
export const QUEUE_STATUSES: readonly ReviewStatus[] = [
  "pending_review",
  "under_review",
  "changes_requested",
];

// A submission can be pulled back while it still sits in the queue.
export const WITHDRAWABLE_STATUSES: readonly ReviewStatus[] = [
  "pending_review",
  "under_review",
];

export type ReviewAction =
  | "submit"
  | "withdraw"
  | "start_review"
  | "approve"
  | "request_changes"
  | "reject"
  | "assign"
  | "publish_now"
  | "resubmit";

// The legal source statuses for each transition. approve is allowed from the
// queue and — for the scheduler publish path — from approved/scheduled.
const TRANSITIONS: Record<ReviewAction, readonly ReviewStatus[]> = {
  submit: ["draft", "changes_requested", "withdrawn", "rejected"],
  withdraw: WITHDRAWABLE_STATUSES,
  start_review: ["pending_review"],
  approve: ["pending_review", "under_review"],
  request_changes: ["pending_review", "under_review"],
  reject: ["pending_review", "under_review"],
  assign: QUEUE_STATUSES,
  publish_now: ["approved", "scheduled"],
  resubmit: ["changes_requested", "rejected"],
};

export type Actor = {
  id: string;
  role: Role;
  // Desk slugs the editor is assigned to. An empty/absent list means the
  // editor covers every desk — admins always do.
  desks?: string[];
};

export type TransitionContext = {
  articleAuthorId?: string;
  articleDesk: string;
  status: ReviewStatus;
  // The reviewer currently assigned to the submission, if any.
  reviewerId?: string;
};

// A role may act on the approval queue. Admins see every desk; editors are
// limited to their assigned desks (no list = all desks). Journalists never
// review.
export function canReviewDesk(actor: Actor, desk: string): boolean {
  if (actor.role === "admin") return true;
  if (actor.role !== "editor") return false;
  if (!actor.desks?.length) return true;
  return actor.desks.includes(desk);
}

// Editors may never decide on their own story. Admins may — but the service
// records it as an audited override, per the newsroom rules.
export function mayDecide(actor: Actor, ctx: TransitionContext): boolean {
  if (!canReviewDesk(actor, ctx.articleDesk)) return false;
  if (actor.role === "editor" && ctx.articleAuthorId === actor.id) return false;
  return true;
}

export type TransitionCheck =
  | { ok: true; override?: boolean }
  | { ok: false; error: string };

// Validates one transition request against the state machine and the actor's
// permissions. The service re-checks the stored status inside the atomic
// update, so a stale read here can never approve the wrong revision.
export function checkTransition(
  action: ReviewAction,
  actor: Actor,
  ctx: TransitionContext,
): TransitionCheck {
  const from = TRANSITIONS[action];
  if (!from.includes(ctx.status)) {
    return { ok: false, error: `That story can't be ${actionLabel(action)} from its current state.` };
  }

  const isAuthor = Boolean(ctx.articleAuthorId && ctx.articleAuthorId === actor.id);

  switch (action) {
    case "submit":
    case "resubmit":
      if (!isAuthor || !isEditorial(actor.role)) {
        return { ok: false, error: "Only the story's author can submit it for review." };
      }
      return { ok: true };
    case "withdraw":
      if (!isAuthor) return { ok: false, error: "Only the author can withdraw a submission." };
      return { ok: true };
    case "assign":
      if (actor.role !== "admin") {
        return { ok: false, error: "Only admins can assign reviewers." };
      }
      return { ok: true };
    case "start_review":
    case "approve":
    case "request_changes":
    case "reject":
      if (!canReviewDesk(actor, ctx.articleDesk)) {
        return { ok: false, error: "You don't review this desk." };
      }
      if (!mayDecide(actor, ctx)) {
        return { ok: false, error: "You can't review your own story — another editor must approve it." };
      }
      // An admin deciding on their own submission is permitted but audited.
      return { ok: true, override: isAuthor && actor.role === "admin" };
    case "publish_now":
      if (actor.role !== "admin") {
        return { ok: false, error: "Only admins can publish directly." };
      }
      return { ok: true };
    default:
      return { ok: false, error: "Unknown action." };
  }
}

export function actionLabel(action: ReviewAction): string {
  switch (action) {
    case "submit": return "submitted";
    case "resubmit": return "resubmitted";
    case "withdraw": return "withdrawn";
    case "start_review": return "taken into review";
    case "approve": return "approved";
    case "request_changes": return "sent back for changes";
    case "reject": return "rejected";
    case "assign": return "reassigned";
    case "publish_now": return "published";
  }
}

// ── Review checklist ───────────────────────────────────────────────────────

export const CHECKLIST_ITEMS = [
  { id: "headline", label: "Headline and standfirst verified" },
  { id: "facts", label: "Facts and claims verified" },
  { id: "sources", label: "Source references checked" },
  { id: "images", label: "Image rights and credits checked" },
  { id: "language", label: "Grammar and readability checked" },
  { id: "policy", label: "Editorial policy compliance" },
  { id: "placeholders", label: "No placeholder content" },
  { id: "seo", label: "SEO metadata reviewed" },
] as const;
export type ChecklistItemId = (typeof CHECKLIST_ITEMS)[number]["id"];

export function isChecklistItemId(value: unknown): value is ChecklistItemId {
  return CHECKLIST_ITEMS.some((item) => item.id === value);
}

export const DEFAULT_REQUIRED_ITEMS: ChecklistItemId[] = CHECKLIST_ITEMS.map((item) => item.id);

// The mandatory checklist items must all be ticked before approval. Items the
// admin marked optional are ignored.
export function missingChecklistItems(
  checklist: Record<string, boolean> | undefined,
  required: readonly string[],
): ChecklistItemId[] {
  return required.filter(
    (id): id is ChecklistItemId => isChecklistItemId(id) && checklist?.[id] !== true,
  );
}

// ── Presentation helpers shared by the dashboards ──────────────────────────

export const STATUS_LABELS: Record<ReviewStatus, string> = {
  draft: "Draft",
  pending_review: "Pending review",
  under_review: "Under review",
  changes_requested: "Changes requested",
  rejected: "Rejected",
  approved: "Approved",
  scheduled: "Scheduled",
  published: "Published",
  withdrawn: "Withdrawn",
};

// Maps each status to its chip class — colours come from globals.css and use
// the design tokens so dark mode stays correct.
export const STATUS_TONES: Record<ReviewStatus, string> = {
  draft: "neutral",
  pending_review: "amber",
  under_review: "blue",
  changes_requested: "amber",
  approved: "green",
  published: "green",
  scheduled: "purple",
  rejected: "red",
  withdrawn: "neutral",
};
