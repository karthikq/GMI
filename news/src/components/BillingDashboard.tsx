"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { submitContactMessage } from "@/app/actions";
import Modal from "@/components/Modal";
import PlanCheckoutButton from "@/components/PlanCheckoutButton";
import { loadCashfreeSdk } from "@/lib/cashfree-client";
import { BUSINESS_DETAILS } from "@/lib/business";
import type { BillingSummary, BillingTransaction, BillingTransactionPage } from "@/lib/billing";
import { PLANS } from "@/lib/plans";

type Props = {
  name: string;
  email: string;
  emailVerified: boolean;
  currentPlan: string;
  paymentStatusSubscriptionId?: string;
};

const STATUSES = ["all", "paid", "failed", "refunded"] as const;
type BillingSort = "date_desc" | "date_asc" | "amount_desc" | "amount_asc";

function currency(value: number, code = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function dateLabel(value?: string) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date)
    : "Not scheduled";
}

function shortDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(date)
    : "—";
}

function downloadCsv(rows: BillingTransaction[]) {
  const columns = [
    "Date",
    "Invoice number",
    "Cashfree order ID",
    "Cashfree payment ID",
    "Plan",
    "Payment method",
    "Base amount",
    "CGST",
    "SGST",
    "Total",
    "Status",
  ];
  const values = rows.map((row) => [
    row.createdAt,
    row.invoiceNumber,
    row.cashfreeOrderId ?? "",
    row.cashfreePaymentId ?? "",
    row.planName,
    row.paymentMethod,
    row.baseAmount,
    row.cgstAmount,
    row.sgstAmount,
    row.totalAmount,
    row.status,
  ]);
  const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const csv = [columns, ...values].map((line) => line.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "gmi-billing-history.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

function Invoice({
  transaction,
  name,
  email,
  onClose,
}: {
  transaction: BillingTransaction;
  name: string;
  email: string;
  onClose: () => void;
}) {
  return (
    <Modal
      label={`GST tax invoice ${transaction.invoiceNumber}`}
      onClose={onClose}
      size="wide"
      panelClassName="billing-invoice-panel"
    >
      <article className="billing-invoice">
        <div className="billing-invoice-top">
          <div>
            <p className="billing-eyebrow">Good Morning Indian</p>
            <h2>GST Tax Invoice</h2>
          </div>
          <span className={`billing-status ${transaction.status}`}>{transaction.status}</span>
        </div>
        <div className="billing-invoice-parties">
          <section>
            <h3>Supplier</h3>
            <strong>{BUSINESS_DETAILS.name}</strong>
            <p>{BUSINESS_DETAILS.proprietor} · {BUSINESS_DETAILS.businessType}</p>
            <p>{BUSINESS_DETAILS.email}</p>
            <p>SAC: 998431</p>
          </section>
          <section>
            <h3>Bill to</h3>
            <strong>{name || "Account holder"}</strong>
            <p>{email || "Email not available"}</p>
          </section>
        </div>
        <dl className="billing-invoice-meta">
          <div><dt>Invoice number</dt><dd>{transaction.invoiceNumber}</dd></div>
          <div><dt>Invoice date</dt><dd>{shortDate(transaction.createdAt)}</dd></div>
          <div><dt>Cashfree order ID</dt><dd>{transaction.cashfreeOrderId ?? "—"}</dd></div>
          <div><dt>Payment method</dt><dd>{transaction.paymentMethod}</dd></div>
        </dl>
        <div className="billing-invoice-lines">
          <div className="billing-invoice-line heading">
            <span>Description</span><span>Amount</span>
          </div>
          <div className="billing-invoice-line">
            <span>{transaction.planName} subscription · SAC 998431</span>
            <span>{currency(transaction.baseAmount, transaction.currency)}</span>
          </div>
          <div className="billing-invoice-line">
            <span>CGST · 9%</span><span>{currency(transaction.cgstAmount, transaction.currency)}</span>
          </div>
          <div className="billing-invoice-line">
            <span>SGST · 9%</span><span>{currency(transaction.sgstAmount, transaction.currency)}</span>
          </div>
          <div className="billing-invoice-line total">
            <strong>Total (inclusive of 18% GST)</strong>
            <strong>{currency(transaction.totalAmount, transaction.currency)}</strong>
          </div>
          {transaction.status === "refunded" && (
            <div className="billing-invoice-line">
              <span>Refund recorded</span>
              <span>−{currency(transaction.refundAmount ?? transaction.totalAmount, transaction.currency)}</span>
            </div>
          )}
        </div>
        <p className="billing-invoice-note">
          Computer-generated invoice for digital subscription services. GST registration
          details are not listed because none are configured for this supplier.
        </p>
        <div className="billing-invoice-actions">
          <button type="button" className="billing-button primary" onClick={() => window.print()}>
            Print / Save as PDF
          </button>
          <button type="button" className="billing-button secondary" onClick={onClose}>Close</button>
        </div>
      </article>
    </Modal>
  );
}

function SupportForm({
  name,
  email,
  transaction,
}: {
  name: string;
  email: string;
  transaction: BillingTransaction;
}) {
  const [state, action, pending] = useActionState(submitContactMessage, null);
  return (
    <form action={action} className="billing-support-form">
      <p className="billing-eyebrow">Billing support</p>
      <h2>How can we help?</h2>
      <p>Your message will include invoice <strong>{transaction.invoiceNumber}</strong>.</p>
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="category" value="subscription" />
      <label>
        Subject
        <input
          name="subject"
          required
          minLength={4}
          maxLength={200}
          defaultValue={`Billing support — ${transaction.invoiceNumber}`}
        />
      </label>
      <label>
        Message
        <textarea
          name="message"
          required
          minLength={10}
          maxLength={5000}
          rows={6}
          defaultValue={`Please help me with invoice ${transaction.invoiceNumber}.`}
        />
      </label>
      <input name="website" tabIndex={-1} autoComplete="off" className="contact-honeypot" aria-hidden="true" />
      <button type="submit" className="billing-button primary" disabled={pending}>
        {pending ? "Sending…" : "Send support request"}
      </button>
      {state && <p className={`billing-feedback ${state.ok ? "success" : "error"}`} role="status">{state.message}</p>}
    </form>
  );
}

export default function BillingDashboard({
  name,
  email,
  emailVerified,
  currentPlan,
  paymentStatusSubscriptionId,
}: Props) {
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const [chartYear, setChartYear] = useState(String(new Date().getFullYear()));
  const [yearFilter, setYearFilter] = useState("all");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("all");
  const [sort, setSort] = useState<BillingSort>("date_desc");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [transactions, setTransactions] = useState<BillingTransactionPage | null>(null);
  const [transactionsError, setTransactionsError] = useState("");
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [selected, setSelected] = useState<BillingTransaction | null>(null);
  const [invoice, setInvoice] = useState<BillingTransaction | null>(null);
  const [support, setSupport] = useState<BillingTransaction | null>(null);
  const [plansOpen, setPlansOpen] = useState(false);
  const [autoPayBusy, setAutoPayBusy] = useState(false);
  const [retrying, setRetrying] = useState("");
  const [feedback, setFeedback] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    fetch(`/api/billing/summary?year=${encodeURIComponent(chartYear)}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load billing summary.");
        return result as BillingSummary;
      })
      .then((result) => {
        if (active) {
          setSummary(result);
          setSummaryError("");
        }
      })
      .catch((error: unknown) => {
        if (active) setSummaryError(error instanceof Error ? error.message : "Could not load billing summary.");
      });
    return () => { active = false; };
  }, [chartYear, refresh]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingTransactions(true);
      setTransactionsError("");
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "10",
        q: search,
        status,
        year: yearFilter,
        sort,
      });
      fetch(`/api/billing/transactions?${params}`, { cache: "no-store" })
        .then(async (response) => {
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "Could not load transactions.");
          return result as BillingTransactionPage;
        })
        .then((result) => { if (active) setTransactions(result); })
        .catch((error: unknown) => {
          if (active) setTransactionsError(error instanceof Error ? error.message : "Could not load transactions.");
        })
        .finally(() => { if (active) setLoadingTransactions(false); });
    }, search ? 220 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [page, search, status, yearFilter, sort, refresh]);

  async function toggleAutoPay() {
    if (!summary) return;
    setAutoPayBusy(true);
    setFeedback("");
    try {
      const response = await fetch("/api/billing/autopay", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ autoPayEnabled: !summary.autoPayEnabled }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Auto-Pay could not be updated.");
      setSummary({ ...summary, autoPayEnabled: result.autoPayEnabled, subscriptionStatus: result.status, nextRenewalDate: result.nextRenewalDate ?? summary.nextRenewalDate });
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Auto-Pay could not be updated.");
    } finally {
      setAutoPayBusy(false);
    }
  }

  async function retryPayment(transaction: BillingTransaction) {
    if (!transaction.cashfreeOrderId) {
      setFeedback("This payment does not have a retryable Cashfree order reference.");
      return;
    }
    setRetrying(transaction.id);
    setFeedback("");
    try {
      const response = await fetch(`/api/billing/retry/${encodeURIComponent(transaction.cashfreeOrderId)}`, {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Payment retry could not be started.");
      await loadCashfreeSdk();
      if (!window.Cashfree) throw new Error("Couldn't load the payment page.");
      const checkout = await window.Cashfree({ mode: result.mode }).checkout({
        paymentSessionId: result.paymentSessionId,
        redirectTarget: "_self",
      });
      if (checkout.error?.message) throw new Error(checkout.error.message);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Payment retry could not be started.");
      setRetrying("");
      setRefresh((value) => value + 1);
    }
  }

  async function exportAll() {
    setFeedback("");
    try {
      const rows: BillingTransaction[] = [];
      let totalPages = 1;
      for (let currentPage = 1; currentPage <= totalPages; currentPage += 1) {
        const params = new URLSearchParams({
          page: String(currentPage),
          pageSize: "100",
          q: search,
          status,
          year: yearFilter,
          sort,
        });
        const response = await fetch(`/api/billing/transactions?${params}`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not export billing history.");
        const data = result as BillingTransactionPage;
        rows.push(...data.transactions);
        totalPages = data.pages;
      }
      downloadCsv(rows);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not export billing history.");
    }
  }

  const chartMax = Math.max(1, ...(summary?.chart.map((entry) => entry.amount) ?? []));
  const pageCount = transactions?.pages ?? 0;
  const cashfreeReference = (transaction: BillingTransaction) =>
    transaction.cashfreeOrderId ?? transaction.cashfreePaymentId;

  return (
    <div className="billing-dashboard">
      <div className="billing-shell">
        <div className="billing-masthead">
          <nav aria-label="Breadcrumb" className="billing-breadcrumb">
            <Link href="/">Home</Link><span aria-hidden="true">/</span>
            <Link href="/profile">Account</Link><span aria-hidden="true">/</span>
            <span aria-current="page">Billing</span>
          </nav>
          <div className="billing-masthead-tools">
            {summary && (
              <span className={`billing-status ${summary.planAmount > 0 ? "active" : "neutral"}`}>
                {summary.planAmount > 0 ? `${summary.planName} · ${summary.subscriptionStatus}` : "Free plan"}
              </span>
            )}
          </div>
        </div>

        <header className="billing-page-heading">
          <div>
            <p className="billing-eyebrow">Account · Membership</p>
            <h1>Billing history</h1>
            <p className="billing-intro">A clear record of your subscription, payments and tax invoices.</p>
          </div>
        </header>

        <section className="billing-hero" aria-labelledby="billing-plan-heading">
          <div className="billing-hero-main">
            <div className="billing-plan-label">
              <span className="billing-plan-dot" aria-hidden="true" />
              <span>Current subscription</span>
              {summary && <span className="billing-status active">{summary.subscriptionStatus}</span>}
            </div>
            <h2 id="billing-plan-heading">
              {summary ? summary.planName : "Your subscription"}
              {summary && summary.planAmount > 0 && (
                <span> — {currency(summary.planAmount)}/month</span>
              )}
            </h2>
            <p className="billing-hero-note">
              {summary?.planAmount
                ? `${summary.billingCycle} billing · price inclusive of 18% GST`
                : "Free access · no recurring charge"}
            </p>
            <div className="billing-hero-details">
              <div><span>Next renewal</span><strong>{dateLabel(summary?.nextRenewalDate)}</strong></div>
              <div><span>Payment method</span><strong>{summary?.paymentMethod ?? "Loading…"}</strong></div>
            </div>
          </div>
          <div className="billing-hero-side">
            {summary?.planAmount ? (
              <label className="billing-autopay">
                <span><strong>Auto-Pay</strong><small>Monthly renewal authorization</small></span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={summary.autoPayEnabled}
                  disabled={autoPayBusy || !["ACTIVE", "CANCELLED", "PAUSED"].includes(summary.subscriptionStatus)}
                  onChange={toggleAutoPay}
                  aria-label="Enable Auto-Pay"
                />
              </label>
            ) : (
              <p className="billing-no-autopay">Auto-Pay is not enabled for this plan.</p>
            )}
            <div className="billing-hero-actions">
              {paymentStatusSubscriptionId && (
                <Link
                  className="billing-button secondary"
                  href={`/payment/status?subscription_id=${encodeURIComponent(paymentStatusSubscriptionId)}`}
                >
                  Payment status
                </Link>
              )}
              <button type="button" className="billing-button primary" onClick={() => setPlansOpen(true)}>Manage Plan</button>
              <button type="button" className="billing-button secondary" onClick={exportAll}>Export CSV</button>
              <button type="button" className="billing-button secondary" onClick={() => {
                document.body.classList.add("billing-print-statement");
                window.print();
                window.setTimeout(() => document.body.classList.remove("billing-print-statement"), 1000);
              }}>Print Statement</button>
            </div>
          </div>
        </section>
        {feedback && <p className="billing-feedback error" role="status">{feedback}</p>}
        {summaryError && <p className="billing-feedback error" role="alert">{summaryError}</p>}

        <section className="billing-kpis" aria-label="Billing summary">
          <article className="billing-kpi">
            <span>Total paid · {chartYear === "all" ? "All time" : chartYear}</span>
            <strong>{summary ? currency(summary.totalPaid) : "—"}</strong>
            <small>Verified charges, less recorded refunds</small>
          </article>
          <article className="billing-kpi">
            <span>Active plan / next renewal</span>
            <strong>{summary?.planName ?? "—"}</strong>
            <small>{summary?.nextRenewalDate ? dateLabel(summary.nextRenewalDate) : "No renewal scheduled"}</small>
          </article>
          <article className="billing-kpi">
            <span>Total GST claimable · {chartYear === "all" ? "All time" : chartYear}</span>
            <strong>{summary ? currency(summary.gstClaimable) : "—"}</strong>
            <small>CGST + SGST on verified charges</small>
          </article>
        </section>

        <section className="billing-chart-panel" aria-labelledby="billing-chart-title">
          <div className="billing-section-heading">
            <div><p className="billing-eyebrow">Payments overview</p><h2 id="billing-chart-title">Subscription spend</h2></div>
            <div className="billing-segmented" aria-label="Chart period">
              <button type="button" className={chartYear === String(summary?.currentYear ?? new Date().getFullYear()) ? "selected" : ""} onClick={() => setChartYear(String(summary?.currentYear ?? new Date().getFullYear()))}>
                {summary?.currentYear ?? new Date().getFullYear()}
              </button>
              <button type="button" className={chartYear === "all" ? "selected" : ""} onClick={() => setChartYear("all")}>All Time</button>
            </div>
          </div>
          <div className="billing-chart" role="group" aria-label={`Spend by ${chartYear === "all" ? "year" : "month"}`}>
            {(summary?.chart ?? []).map((entry) => (
              <div className="billing-chart-item" key={`${entry.year}-${entry.month ?? "year"}`}>
                <button
                  type="button"
                  className="billing-chart-bar"
                  style={{ height: `${Math.max(3, (entry.amount / chartMax) * 100)}%` }}
                  title={`${entry.label}: ${currency(entry.amount)}`}
                  aria-label={`${entry.label}: ${currency(entry.amount)}`}
                />
                <span>{entry.label}</span>
              </div>
            ))}
            {!summary?.chart.length && <p className="billing-chart-empty">Verified charges will appear here.</p>}
          </div>
          {summary && <p className="billing-chart-caption">Hover or focus a bar to see the total for that period.</p>}
        </section>

        <section className="billing-ledger" aria-labelledby="billing-ledger-title">
          <div className="billing-section-heading ledger-heading">
            <div><p className="billing-eyebrow">Your account activity</p><h2 id="billing-ledger-title">Transactions</h2></div>
            <span className="billing-ledger-count">{transactions?.total ?? 0} records</span>
          </div>
          <div className="billing-toolbar">
            <label className="billing-search">
              <span className="sr-only">Search invoices and plans</span>
              <input
                type="search"
                value={search}
                placeholder="Search invoice, order ID, or plan"
                onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              />
            </label>
            <label><span className="sr-only">Status</span>
              <select value={status} onChange={(event) => { setStatus(event.target.value as (typeof STATUSES)[number]); setPage(1); }}>
                {STATUSES.map((value) => <option key={value} value={value}>{value === "all" ? "All statuses" : value[0].toUpperCase() + value.slice(1)}</option>)}
              </select>
            </label>
            <label><span className="sr-only">Year</span>
              <select value={yearFilter} onChange={(event) => { setYearFilter(event.target.value); setPage(1); }}>
                <option value="all">All years</option>
                {Array.from({ length: 10 }, (_, index) => String(new Date().getFullYear() - index)).map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
            <label><span className="sr-only">Sort transactions</span>
              <select value={sort} onChange={(event) => { setSort(event.target.value as BillingSort); setPage(1); }}>
                <option value="date_desc">Newest first</option><option value="date_asc">Oldest first</option>
                <option value="amount_desc">Amount: high to low</option><option value="amount_asc">Amount: low to high</option>
              </select>
            </label>
          </div>

          {transactionsError && <p className="billing-feedback error" role="alert">{transactionsError}</p>}
          {loadingTransactions && <p className="billing-loading" role="status">Loading transactions…</p>}
          {!loadingTransactions && !transactionsError && transactions?.transactions.length === 0 && (
            <div className="billing-empty">
              <h3>No transactions found</h3>
              <p>
                {transactions?.total === 0 && status === "all" && !search
                  ? "Cashfree-confirmed plan charges will appear here. Authorizing an Auto-Pay mandate does not itself collect the monthly plan price."
                  : "Try changing the search or filters to find another transaction."}
              </p>
            </div>
          )}
          {transactions?.transactions.length ? (
            <>
              <div className="billing-table-wrap">
                <table className="billing-table">
                  <thead><tr>
                    <th scope="col">Date</th><th scope="col">Invoice</th><th scope="col">Plan & description</th>
                    <th scope="col">Payment method</th><th scope="col">Base + 18% GST</th>
                    <th scope="col">Status</th><th scope="col">Actions</th>
                  </tr></thead>
                  <tbody>{transactions.transactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td data-label="Date">{shortDate(transaction.createdAt)}</td>
                      <td data-label="Invoice">
                        <button type="button" className="billing-invoice-link" onClick={() => setSelected(transaction)}>{transaction.invoiceNumber}</button>
                      </td>
                      <td data-label="Plan & description"><strong>{transaction.planName}</strong><small>{transaction.description}</small></td>
                      <td data-label="Payment method">{transaction.paymentMethod}</td>
                      <td data-label="Base + GST"><strong>{currency(transaction.totalAmount, transaction.currency)}</strong><small>{currency(transaction.baseAmount, transaction.currency)} + {currency(transaction.cgstAmount + transaction.sgstAmount, transaction.currency)} GST</small></td>
                      <td data-label="Status"><span className={`billing-status ${transaction.status}`}>{transaction.status}</span></td>
                      <td data-label="Actions" className="billing-row-actions">
                        <button type="button" onClick={() => setSelected(transaction)}>Receipt</button>
                        {(transaction.status === "paid" || transaction.status === "refunded") && (
                          <button type="button" onClick={() => setInvoice(transaction)}>GST Invoice</button>
                        )}
                        {transaction.retryable && (
                          <button type="button" disabled={retrying === transaction.id} onClick={() => retryPayment(transaction)}>
                            {retrying === transaction.id ? "Retrying…" : "Retry payment"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <div className="billing-mobile-transactions">
                {transactions.transactions.map((transaction) => (
                  <article className="billing-mobile-card" key={transaction.id}>
                    <div className="billing-mobile-card-head">
                      <div><span>{shortDate(transaction.createdAt)}</span><strong>{transaction.planName}</strong></div>
                      <span className={`billing-status ${transaction.status}`}>{transaction.status}</span>
                    </div>
                    <button type="button" className="billing-invoice-link" onClick={() => setSelected(transaction)}>{transaction.invoiceNumber}</button>
                    <p>{transaction.paymentMethod} · {currency(transaction.totalAmount, transaction.currency)}</p>
                    <p className="billing-mobile-tax">{currency(transaction.baseAmount, transaction.currency)} base + {currency(transaction.cgstAmount + transaction.sgstAmount, transaction.currency)} GST</p>
                    <div className="billing-row-actions">
                      <button type="button" onClick={() => setSelected(transaction)}>Receipt</button>
                      {(transaction.status === "paid" || transaction.status === "refunded") && <button type="button" onClick={() => setInvoice(transaction)}>GST Invoice</button>}
                      {transaction.retryable && <button type="button" disabled={retrying === transaction.id} onClick={() => retryPayment(transaction)}>{retrying === transaction.id ? "Retrying…" : "Retry payment"}</button>}
                    </div>
                  </article>
                ))}
              </div>
              {pageCount > 1 && (
                <nav className="billing-pagination" aria-label="Transaction pages">
                  <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
                  <span>Page {page} of {pageCount}</span>
                  <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}>Next</button>
                </nav>
              )}
            </>
          ) : null}
        </section>
        <p className="billing-security-note">Receipts are shown only for Cashfree-verified payments. For assistance, open a transaction receipt and contact billing support.</p>
      </div>

      {plansOpen && (
        <Modal label="Manage your subscription plan" onClose={() => setPlansOpen(false)} size="wide" panelClassName="billing-plans-panel">
          <div className="billing-manage-plans">
            <p className="billing-eyebrow">Membership options</p>
            <h2>Manage your plan</h2>
            <p>
              Review our <Link href="/terms-and-conditions">Terms and Conditions</Link> and{" "}
              <Link href="/refund-policy">Refund Policy</Link> before subscribing.
            </p>
            <hr />
            <div className="billing-plan-cards">
              {PLANS.map((item) => {
                const active = (summary?.planId ?? currentPlan) === item.id;
                return (
                  <section key={item.id} className={`billing-plan-card${item.recommended ? " recommended" : ""}${active ? " current" : ""}`}>
                    {active && <span className="billing-plan-badge active">YOUR PLAN</span>}
                    {!active && item.recommended && <span className="billing-plan-badge">RECOMMENDED</span>}
                    <h3>{item.name}</h3>
                    <p className="billing-plan-price">{item.price}<span> / {item.term}</span></p>
                    <small>{item.amount ? "Inclusive of 18% GST" : "No charge"}</small>
                    <ul>{item.features.map((feature) => (
                      <li key={feature.text} className={feature.included ? "included" : "excluded"}>
                        <span aria-hidden="true">{feature.included ? "✓" : "×"}</span>{feature.text}
                      </li>
                    ))}</ul>
                    {item.amount > 0 ? (
                      emailVerified ? (
                        <PlanCheckoutButton
                          plan={item}
                          current={active}
                          name={name}
                          email={email}
                          subscriptionId={paymentStatusSubscriptionId}
                        />
                      ) : (
                        <Link className="billing-button secondary" href="/profile/security">Verify email to continue</Link>
                      )
                    ) : (
                      <button type="button" className={`billing-button ${active ? "muted-current" : "secondary"}`} disabled>
                        {active ? "CURRENT PLAN" : "Free plan"}
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </Modal>
      )}

      {selected && (
        <Modal label={`Receipt for ${selected.invoiceNumber}`} onClose={() => setSelected(null)} panelClassName="billing-drawer-panel">
          <aside className="billing-receipt-drawer">
            <p className="billing-eyebrow">Transaction receipt</p>
            <h2>{selected.planName}</h2>
            <p className="billing-receipt-date">{dateLabel(selected.createdAt)}</p>
            <span className={`billing-status ${selected.status}`}>{selected.status}</span>
            <div className="billing-receipt-total">
              <span>{selected.status === "paid" ? "Total charged" : selected.status === "refunded" ? "Original charge" : "Attempted total"}</span>
              <strong>{currency(selected.totalAmount, selected.currency)}</strong>
            </div>
            <dl className="billing-receipt-details">
              <div><dt>Invoice number</dt><dd>{selected.invoiceNumber}</dd></div>
              <div><dt>Cashfree order ID</dt><dd>{selected.cashfreeOrderId ?? "—"}</dd></div>
              <div><dt>Cashfree payment ID</dt><dd>{selected.cashfreePaymentId ?? "—"}</dd></div>
              <div><dt>Payment method</dt><dd>{selected.paymentMethod}{selected.paymentMethodDetails ? ` · ${selected.paymentMethodDetails}` : ""}</dd></div>
              <div><dt>Taxable amount</dt><dd>{currency(selected.baseAmount, selected.currency)}</dd></div>
              <div><dt>CGST · 9%</dt><dd>{currency(selected.cgstAmount, selected.currency)}</dd></div>
              <div><dt>SGST · 9%</dt><dd>{currency(selected.sgstAmount, selected.currency)}</dd></div>
              <div><dt>SAC</dt><dd>998431</dd></div>
              {selected.refundAmount !== undefined && <div><dt>Refund recorded</dt><dd>{currency(selected.refundAmount, selected.currency)}</dd></div>}
            </dl>
            <div className="billing-drawer-actions">
              {selected.status === "paid" && cashfreeReference(selected) && (
                <a className="billing-button secondary" href={`/api/payments/${encodeURIComponent(cashfreeReference(selected)! )}/receipt`}>Download receipt</a>
              )}
              {(selected.status === "paid" || selected.status === "refunded") && (
                <button type="button" className="billing-button primary" onClick={() => { setInvoice(selected); setSelected(null); }}>GST Invoice</button>
              )}
              {selected.retryable && <button type="button" className="billing-button primary" disabled={retrying === selected.id} onClick={() => retryPayment(selected)}>{retrying === selected.id ? "Retrying…" : "Retry payment"}</button>}
              <button type="button" className="billing-button secondary" onClick={() => { setSupport(selected); setSelected(null); }}>Contact billing support</button>
            </div>
          </aside>
        </Modal>
      )}

      {invoice && <Invoice transaction={invoice} name={name} email={email} onClose={() => setInvoice(null)} />}
      {support && (
        <Modal label={`Billing support for ${support.invoiceNumber}`} onClose={() => setSupport(null)} panelClassName="billing-support-panel">
          <SupportForm name={name} email={email} transaction={support} />
        </Modal>
      )}
    </div>
  );
}
