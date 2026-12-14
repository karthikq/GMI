import Link from "next/link";
import { BUSINESS_DETAILS } from "@/lib/business";

export default function SubscriptionSupport() {
  return (
    <p className="subscription-support">
      For subscription, billing, payment or refund-related enquiries, contact us at{" "}
      <a href={`mailto:${BUSINESS_DETAILS.email}`}>{BUSINESS_DETAILS.email}</a>. See our{" "}
      <Link href="/terms-and-conditions">Terms and Conditions</Link> and{" "}
      <Link href="/refund-policy">Refund and Cancellation Policy</Link>.
    </p>
  );
}
