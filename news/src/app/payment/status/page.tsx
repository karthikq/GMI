import type { Metadata } from "next";
import PaymentStatus from "@/components/PaymentStatus";

export const metadata: Metadata = {
  title: "Subscription status",
  robots: { index: false, follow: false },
};

export default async function PaymentStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ subscription_id?: string; next?: string }>;
}) {
  const params = await searchParams;
  return (
    <PaymentStatus
      subscriptionId={params.subscription_id ?? ""}
      returnPath={params.next ?? "/"}
    />
  );
}
