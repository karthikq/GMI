import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/States";
import SubscriptionCheckout from "@/components/SubscriptionCheckout";
import SubscriptionSupport from "@/components/SubscriptionSupport";
import { getSessionUser } from "@/lib/auth";
import { PLANS } from "@/lib/plans";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

async function Checkout({ searchParams }: { searchParams: Promise<{ plan?: string; next?: string }> }) {
  const { plan, next } = await searchParams;
  const planObj = PLANS.find((p) => p.id === plan && p.amount > 0);
  if (!planObj) notFound();
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!user.email || !user.emailVerifiedAt) {
    return (
      <>
        <header className="page-head">
          <p className="kicker">Membership</p>
          <h1>{planObj.name} — checkout</h1>
          <p>Verify an email address before continuing to payment.</p>
        </header>
        <p className="form-note">
          <Link href="/profile/security">Add or verify an email address in account security →</Link>
        </p>
      </>
    );
  }
  return (
    <>
      <header className="page-head">
        <p className="kicker">Membership</p>
        <h1>{planObj.name} — checkout</h1>
        <p>
          {`${planObj.price} is billed monthly through a Cashfree Autopay mandate.`}{" "}
          <Link href="/subscribe">Back to plans</Link>
        </p>
      </header>
      <SubscriptionCheckout
        plan={planObj}
        isUpgrade={
          user.plan === "premium" &&
          planObj.id === "premium-plus" &&
          user.subscription?.status?.toUpperCase() === "ACTIVE"
        }
        returnPath={next}
        subscriptionId={user.subscription?.id ?? user.subscription?.cfId}
        name={user.name}
        email={user.email}
      />
      <SubscriptionSupport />
    </>
  );
}

export default function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; next?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Checkout searchParams={searchParams} />
    </Suspense>
  );
}
