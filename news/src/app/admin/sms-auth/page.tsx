import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import {
  fast2SmsConfigurationStatus,
  fetchFast2SmsWalletBalance,
} from "@/lib/fast2sms";

export const metadata: Metadata = {
  title: "Phone verification monitoring",
  robots: { index: false },
};

type SmsMetric = {
  _id: {
    kind: string;
    status: string;
    deliveryStatus?: string;
  };
  count: number;
  amountDebited: number;
  amountCount: number;
};

type SmsSummary = {
  today: SmsMetric[];
  month: SmsMetric[];
};

function count(
  metrics: SmsMetric[],
  kind: string,
  status?: string,
  deliveryStatus?: string,
): number {
  return metrics
    .filter((metric) =>
      metric._id.kind === kind
      && (!status || metric._id.status === status)
      && (!deliveryStatus || metric._id.deliveryStatus === deliveryStatus))
    .reduce((sum, metric) => sum + metric.count, 0);
}

function usageLimit(name: string, fallback: number, max: number): number | null {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 && value <= max ? value : null;
}

function cost(metrics: SmsMetric[]): string {
  const amountCount = metrics.reduce((sum, metric) => sum + metric.amountCount, 0);
  if (!amountCount) return "Awaiting provider reports";
  const amount = metrics.reduce((sum, metric) => sum + metric.amountDebited, 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

async function SmsAuthContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin?next=/admin/sms-auth");
  if (user.role !== "admin") {
    return (
      <section className="compose">
        <p className="kicker">Admin</p>
        <h1>Phone verification monitoring</h1>
        <p className="form-note error" role="status">
          This dashboard is only available to admins.
        </p>
      </section>
    );
  }

  await io();
  await connect();
  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const date = now.toISOString().slice(0, 10);
  const month = date.slice(0, 7);
  const [summaries, dailyUsage, monthlyUsage] = await Promise.all([
    collections.smsAuthEvents.aggregate<SmsSummary>([
      { $match: { createdAt: { $gte: monthStart } } },
      {
        $facet: {
          today: [
            { $match: { createdAt: { $gte: todayStart } } },
            {
              $group: {
                _id: { kind: "$kind", status: "$status", deliveryStatus: "$deliveryStatus" },
                count: { $sum: 1 },
                amountDebited: { $sum: "$amountDebited" },
                amountCount: {
                  $sum: { $cond: [{ $isNumber: "$amountDebited" }, 1, 0] },
                },
              },
            },
          ],
          month: [
            {
              $group: {
                _id: { kind: "$kind", status: "$status", deliveryStatus: "$deliveryStatus" },
                count: { $sum: 1 },
                amountDebited: { $sum: "$amountDebited" },
                amountCount: {
                  $sum: { $cond: [{ $isNumber: "$amountDebited" }, 1, 0] },
                },
              },
            },
          ],
        },
      },
    ]).toArray(),
    collections.smsUsageCounters.findOne({ _id: `global:day:${date}` }),
    collections.smsUsageCounters.findOne({ _id: `global:month:${month}` }),
  ]);
  const summary = summaries[0] ?? { today: [], month: [] };
  const dailyLimit = usageLimit("SMS_DAILY_SEND_LIMIT", 100, 1_000_000);
  const monthlyLimit = usageLimit("SMS_MONTHLY_SEND_LIMIT", 1000, 10_000_000);

  let providerStatus: string;
  let walletBalance: string;
  const configurationStatus = fast2SmsConfigurationStatus();
  if (configurationStatus === "disabled") {
    providerStatus = "Disabled";
    walletBalance = "Not queried";
  } else if (configurationStatus === "misconfigured") {
    providerStatus = "Misconfigured";
    walletBalance = "Unavailable";
  } else {
    try {
      const balance = await fetchFast2SmsWalletBalance();
      providerStatus = "Connected";
      walletBalance = new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }).format(balance);
    } catch {
      providerStatus = "Unavailable";
      walletBalance = "Unavailable";
    }
  }

  const verificationAttempts = count(summary.month, "verify", "verified")
    + count(summary.month, "verify", "rejected");
  const failureRate = verificationAttempts
    ? `${((count(summary.month, "verify", "rejected") / verificationAttempts) * 100).toFixed(1)}%`
    : "—";

  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Phone verification monitoring</h1>
        <p>
          Aggregate Fast2SMS activity in UTC.{" "}
          <Link href="/admin" className="more">Admin dashboard →</Link>
        </p>
      </header>
      <h2>Today</h2>
      <dl className="profile-stats">
        <div><dt>SMS requests</dt><dd>{count(summary.today, "send")}</dd></div>
        <div><dt>Accepted</dt><dd>{count(summary.today, "send", "accepted")}</dd></div>
        <div><dt>Failed</dt><dd>{count(summary.today, "send", "failed")}</dd></div>
        <div><dt>Delivered</dt><dd>{count(summary.today, "send", undefined, "delivered")}</dd></div>
        <div><dt>Daily usage</dt><dd>{dailyUsage?.count ?? 0} / {dailyLimit ?? "Invalid limit"}</dd></div>
        <div><dt>Estimated cost</dt><dd>{cost(summary.today)}</dd></div>
      </dl>
      <h2>This month</h2>
      <dl className="profile-stats">
        <div><dt>SMS requests</dt><dd>{count(summary.month, "send")}</dd></div>
        <div><dt>Accepted</dt><dd>{count(summary.month, "send", "accepted")}</dd></div>
        <div><dt>Failed</dt><dd>{count(summary.month, "send", "failed")}</dd></div>
        <div><dt>Delivered</dt><dd>{count(summary.month, "send", undefined, "delivered")}</dd></div>
        <div><dt>Monthly usage</dt><dd>{monthlyUsage?.count ?? 0} / {monthlyLimit ?? "Invalid limit"}</dd></div>
        <div><dt>Estimated cost</dt><dd>{cost(summary.month)}</dd></div>
      </dl>
      <dl className="profile-stats">
        <div><dt>Verified OTPs this month</dt><dd>{count(summary.month, "verify", "verified")}</dd></div>
        <div><dt>Rejected OTPs this month</dt><dd>{count(summary.month, "verify", "rejected")}</dd></div>
        <div><dt>Verification failure rate</dt><dd>{failureRate}</dd></div>
        <div><dt>Provider status</dt><dd>{providerStatus}</dd></div>
        <div><dt>Fast2SMS wallet</dt><dd>{walletBalance}</dd></div>
      </dl>
      <p className="side-note">
        Delivery and expenditure figures are based on Fast2SMS delivery callbacks. Accepted means the provider accepted the send request; it does not guarantee delivery. Phone numbers, OTP values and API credentials are never displayed.
      </p>
    </>
  );
}

export default function SmsAuthAdminPage() {
  return <SmsAuthContent />;
}
