import type { Metadata } from "next";
import { redirect } from "next/navigation";
import BillingDashboard from "@/components/BillingDashboard";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Billing history",
  robots: { index: false, follow: false },
};

export default async function BillingHistoryPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin?next=%2Fprofile%2Fbilling");

  return (
    <BillingDashboard
      name={user.name}
      email={user.email ?? ""}
      emailVerified={Boolean(user.emailVerifiedAt)}
      currentPlan={user.plan ?? "free"}
      paymentStatusSubscriptionId={user.subscription?.id ?? user.subscription?.cfId}
    />
  );
}
