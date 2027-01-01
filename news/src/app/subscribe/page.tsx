import Link from "next/link";
import { Suspense } from "react";
import { choosePlan } from "@/app/actions";
import ClearStatusParam from "@/components/ClearStatusParam";
import CancelSubscriptionButton from "@/components/CancelSubscriptionButton";
import Confetti from "@/components/Confetti";
import PlanCheckoutButton from "@/components/PlanCheckoutButton";
import SubscriptionSupport from "@/components/SubscriptionSupport";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { getAudioConfig } from "@/lib/audio/config";
import { awaitReconcile } from "@/lib/cashfree";
import { effectivePlan } from "@/lib/entitlements";
import { getPremiumPlusFlags, type PremiumPlusFlags } from "@/lib/featureFlags";
import { PLANS, type Plan } from "@/lib/plans";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Subscribe",
  description: "Explore Good Morning Indian subscription plans and reader benefits.",
  path: "/subscribe",
});

// Feature rows for the comparison table — flag-gated rows only appear when
// the capability is actually switched on and working, so the page never
// sells a feature that isn't there.
type CompareRow = {
  label: string;
  free: boolean;
  premium: boolean;
  plus: boolean;
  flag?: keyof PremiumPlusFlags;
  needsAudio?: boolean;
};

const COMPARE_ROWS: CompareRow[] = [
  { label: "Unlimited free news", free: true, premium: true, plus: true },
  { label: "Breaking news alerts", free: true, premium: true, plus: true },
  { label: "Daily newsletter", free: true, premium: true, plus: true },
  { label: "Bookmark articles", free: true, premium: true, plus: true },
  { label: "Premium articles", free: false, premium: true, plus: true },
  { label: "Ad-free reading", free: false, premium: true, plus: true },
  { label: "Exclusive newsletter", free: false, premium: true, plus: true },
  { label: "Exclusive deep-dive reports", free: false, premium: false, plus: true, flag: "deep-dives" },
  { label: "Listen to news articles", free: false, premium: false, plus: true, flag: "article-audio", needsAudio: true },
  { label: "Advanced premium archives", free: false, premium: false, plus: true, flag: "premium-archives" },
  { label: "Early access to selected stories", free: false, premium: false, plus: true, flag: "early-access" },
  { label: "Exclusive interviews & research reports", free: false, premium: false, plus: true },
];

const STATUS_MESSAGES: Record<string, { kind: "ok" | "error"; text: string }> = {
  success: { kind: "ok", text: "You're subscribed — your plan is now active." },
  pending: {
    kind: "ok",
    text: "Your payment is awaiting provider confirmation. Premium access starts only after verification.",
  },
  failed: { kind: "error", text: "The payment didn't complete. Nothing was charged — try again." },
  cancelled: { kind: "error", text: "The payment was cancelled. No new subscription period was activated." },
};

// A plan's advertised features, minus anything the site's switches have
// turned off or that lacks a working pipeline (audio without TTS config).
function advertisedFeatures(
  plan: Plan,
  flags: PremiumPlusFlags,
  audioEnabled: boolean,
): Plan["features"] {
  return plan.features.filter((feature) => {
    if (feature.flag && !flags[feature.flag]) return false;
    if (feature.needsAudioConfig && !audioEnabled) return false;
    return true;
  });
}

async function Plans({
  searchParams,
}: {
  searchParams:   Promise<{ status?: string }>;
}) {
  const [params, sessionUser, flags, audioConfig] = await Promise.all([
    searchParams,
    getSessionUser(),
    getPremiumPlusFlags(),
    getAudioConfig(),
  ]);
  const audioEnabled = audioConfig.enabled;
  const rows = COMPARE_ROWS.filter(
    (row) => (!row.flag || flags[row.flag]) && (!row.needsAudio || audioEnabled),
  );
  let user = sessionUser;
  let status = params.status;
  const sub = user?.pendingSubscription ?? user?.subscription;
  const nonFinalCashfreeStatuses = new Set([
    "created",
    "INITIATING",
    "INITIALIZED",
    "PENDING",
    "BANK_APPROVAL_PENDING",
    "",
  ]);
  if (
    sub?.id &&
    process.env.CASHFREE_API_KEY &&
    process.env.CASHFREE_API_SECRET &&
    (nonFinalCashfreeStatuses.has(sub.status ?? "") ||
      (sub.status === "ACTIVE" && sub.planId && user?.plan !== sub.planId))
  ) {
    const outcome = await awaitReconcile(sub.id, 2).catch(() => null);
    if (outcome === "success" || outcome === "cancelled") {
      user = await getSessionUser();
      status = outcome;
    }
  }
  const notice = status ? STATUS_MESSAGES[status] : undefined;
  const currentPlan = effectivePlan({
    plan: user?.plan,
    subscription: user?.subscription,
  });
  const onPaidPlan = PLANS.some((p) => p.id === currentPlan && p.amount > 0);
  return (
    <>
      {status === "success" && <Confetti />}
      {notice && <ClearStatusParam />}
      <header className="page-head">
        <p className="kicker">Membership</p>
        <h1>Recommended subscription plans</h1>
        <p>
          Digital news subscriptions with premium articles, ad-free reading and other plan
          benefits. All prices are in Indian rupees (INR). Cashfree Autopay bills monthly after you authorize a mandate.
        </p>
        <p>
          Review our <Link href="/terms-and-conditions">Terms and Conditions</Link> and{" "}
          <Link href="/refund-policy">Refund Policy</Link> before subscribing.
        </p>
        {notice && <p className={`form-note ${notice.kind}`}>{notice.text}</p>}
      </header>
      <div className="plans">
        {PLANS.map((plan) => {
          const current = currentPlan === plan.id;
          const subscriptionId = user?.subscription?.id ?? user?.subscription?.cfId;
          const pendingUpgrade =
            plan.id === "premium-plus" &&
            user?.pendingSubscription?.planId === "premium-plus" &&
            ![
              "CANCELLED",
              "CUSTOMER_CANCELLED",
              "COMPLETED",
              "EXPIRED",
              "LINK_EXPIRED",
              "CARD_EXPIRED",
              "FAILED",
            ].includes(String(user.pendingSubscription.status ?? "").toUpperCase());
          const canCancel =
            current &&
            plan.amount > 0 &&
            user?.subscription?.provider === "cashfree" &&
            user.subscription.status === "ACTIVE" &&
            Boolean(subscriptionId);
          return (
            <section
              key={plan.id}
              className={`plan${plan.recommended ? " recommended" : ""}${current ? " current" : ""}`}
            >
              {current ? (
                <span className="plan-badge your-plan">Your plan</span>
              ) : (
                plan.recommended && <span className="plan-badge">Recommended</span>
              )}
              <h2>{plan.name}</h2>
              <p className="plan-price">{plan.price}</p>
              <p className="plan-term">{plan.term}</p>
              <ul className="plan-features">
                {advertisedFeatures(plan, flags, audioEnabled).map((feature) => (
                  <li key={feature.text} className={feature.included ? "on" : "off"}>
                    {feature.text}
                  </li>
                ))}
              </ul>
              {plan.amount > 0 && user && user.email && user.emailVerifiedAt ? (
                <>
                  <PlanCheckoutButton
                    plan={plan}
                    current={current}
                    upgrade={currentPlan === "premium" && plan.id === "premium-plus"}
                    upgradePending={pendingUpgrade}
                    pendingSubscriptionId={
                      user?.pendingSubscription?.id ?? user?.pendingSubscription?.cfId
                    }
                    name={user.name}
                    email={user.email}
                    subscriptionId={subscriptionId}
                  />
                  {canCancel && <CancelSubscriptionButton />}
                </>
              ) : plan.amount > 0 && user ? (
                <p className="side-note">
                  <Link href="/profile/security">Verify an email address to continue to checkout →</Link>
                </p>
              ) : (
                <form action={choosePlan} className="plan-cta">
                  <input type="hidden" name="plan" value={plan.id} />
                  <button type="submit" className="button" disabled={current || onPaidPlan}>
                    {current ? "Current plan" : plan.cta}
                  </button>
                </form>
              )}
            </section>
          );
        })}
      </div>
      <section className="plan-compare" aria-label="Plan comparison">
        <h2>Compare plans</h2>
        <div className="plan-compare-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Feature</th>
                {PLANS.map((plan) => (
                  <th key={plan.id} scope="col">
                    {plan.name}
                    <span className="plan-compare-price">
                      {plan.price} · {plan.term}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className={row.free ? "on" : "off"} aria-label={row.free ? "Included" : "Not included"}>
                    {row.free ? "✓" : "—"}
                  </td>
                  <td className={row.premium ? "on" : "off"} aria-label={row.premium ? "Included" : "Not included"}>
                    {row.premium ? "✓" : "—"}
                  </td>
                  <td className={row.plus ? "on" : "off"} aria-label={row.plus ? "Included" : "Not included"}>
                    {row.plus ? "✓" : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {!user && (
        <p className="plans-note">You&rsquo;ll be asked to sign in before your plan is saved.</p>
      )}
      <SubscriptionSupport />
    </>
  );
}

export default function SubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; transactionId?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Plans searchParams={searchParams} />
    </Suspense>
  );
}
