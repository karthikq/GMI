"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { deleteMarketAlert, setMarketAlert } from "@/app/markets/actions";
import type { MarketAlertRow } from "@/lib/api";
import { formatAmount } from "@/lib/markets";

export default function PriceAlert({
  slug,
  price,
  currency,
  alerts,
  signedIn,
  canAlert,
}: {
  slug: string;
  price: number;
  currency: string;
  alerts: MarketAlertRow[];
  signedIn: boolean;
  canAlert: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(setMarketAlert, null);

  if (!signedIn) {
    return (
      <Link href="/signin" className="quote-action" title="Sign in to set price alerts">
        Price alert
      </Link>
    );
  }
  return (
    <div className="alert-ctrl">
      <button
        type="button"
        className={`quote-action${open ? " active" : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        Price alert{alerts.length ? ` · ${alerts.filter((a) => !a.triggered).length}` : ""}
      </button>
      {open && (
        <div className="alert-pop">
          {canAlert ? (
            <form action={action} className="alert-form">
              <input type="hidden" name="slug" value={slug} />
              <div className="alert-row">
                <select name="direction" defaultValue="above" aria-label="Direction">
                  <option value="above">Above</option>
                  <option value="below">Below</option>
                </select>
                <input
                  type="number"
                  name="price"
                  step="any"
                  min="0"
                  required
                  defaultValue={Number(price.toFixed(2))}
                  aria-label={`Alert price in ${currency}`}
                />
                <button type="submit" className="button" disabled={pending}>
                  {pending ? "Setting…" : "Set"}
                </button>
              </div>
              {state && (
                <p className={state.ok ? "form-note ok" : "form-note error"} role="status">
                  {state.message}
                </p>
              )}
            </form>
          ) : (
            <p className="alert-note">
              Custom price alerts are a <strong>Premium</strong> feature.{" "}
              <Link href="/subscribe">Upgrade your plan</Link>.
            </p>
          )}
          {alerts.length > 0 && (
            <ul className="alert-list">
              {alerts.map((a) => (
                <li key={a.id} className={a.triggered ? "triggered" : ""}>
                  <span>
                    {a.direction === "above" ? "Above" : "Below"} {formatAmount(a.price)}
                    {a.triggered ? " · triggered" : a.lastPrice != null ? ` · now ${formatAmount(a.lastPrice)}` : ""}
                  </span>
                  <form action={deleteMarketAlert.bind(null, a.id, slug)}>
                    <button type="submit" className="alert-del" aria-label="Delete alert">
                      ×
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
