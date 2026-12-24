"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { MarketAlertRow } from "@/lib/api";
import styles from "./PriceAlertPopover.module.css";

export default function PriceAlert({
  slug,
  price,
  currency,
  alerts: initialAlerts,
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
  const [alerts, setAlerts] = useState(initialAlerts);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [mobilePlacement, setMobilePlacement] = useState<{ top: number; left: number; width: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeCount = alerts.filter((alert) => alert.status === "active").length;

  const togglePopover = () => {
    if (open) {
      setOpen(false);
      return;
    }
    if (window.matchMedia("(max-width: 560px)").matches) {
      const bounds = triggerRef.current?.getBoundingClientRect();
      if (bounds) {
        const width = Math.min(390, window.innerWidth - 24);
        const left = Math.max(12, Math.min(bounds.right - width, window.innerWidth - width - 12));
        setMobilePlacement({ top: bounds.bottom + 8, left, width });
      }
    } else {
      setMobilePlacement(null);
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const placePopover = () => {
      if (!window.matchMedia("(max-width: 560px)").matches) {
        setMobilePlacement(null);
        return;
      }
      const trigger = triggerRef.current;
      if (!trigger) return;
      const bounds = trigger.getBoundingClientRect();
      const width = Math.min(390, window.innerWidth - 24);
      const left = Math.max(12, Math.min(bounds.right - width, window.innerWidth - width - 12));
      setMobilePlacement({ top: bounds.bottom + 8, left, width });
    };
    const pointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    placePopover();
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", placePopover);
    window.addEventListener("scroll", placePopover, true);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", placePopover);
      window.removeEventListener("scroll", placePopover, true);
    };
  }, [open]);

  if (!signedIn) {
    return <Link href="/signin" className={styles.trigger}>Price alert · 0</Link>;
  }

  const create = async (form: FormData) => {
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/markets/alerts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug,
          condition: form.get("condition"),
          targetPrice: Number(form.get("targetPrice")),
          repeat: form.get("repeat") === "on",
          channels: {
            inApp: form.get("inApp") === "on",
            push: form.get("push") === "on",
            email: form.get("email") === "on",
          },
        }),
      });
      const data = await res.json() as { id?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Couldn't set alert.");
      const condition = String(form.get("condition")) as MarketAlertRow["direction"];
      const targetPrice = Number(form.get("targetPrice"));
      setAlerts((rows) => [{
        id: String(data.id ?? ""),
        slug,
        symbol: slug,
        direction: condition,
        price: targetPrice,
        lastPrice: price,
        triggered: false,
        status: "active",
        repeat: form.get("repeat") === "on",
        channels: { inApp: true, push: true, email: false },
        createdAt: new Date().toISOString(),
      }, ...rows]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't set alert.");
    } finally {
      setPending(false);
    }
  };

  const remove = async (id: string) => {
    const previous = alerts;
    setAlerts((rows) => rows.filter((row) => row.id !== id));
    const res = await fetch(`/api/markets/alerts/${id}`, { method: "DELETE" });
    if (!res.ok) setAlerts(previous);
  };

  const rearm = async (id: string) => {
    const res = await fetch(`/api/markets/alerts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rearm: true }),
    });
    if (res.ok) setAlerts((rows) => rows.map((row) =>
      row.id === id ? { ...row, status: "active", triggered: false } : row,
    ));
  };

  return (
    <div ref={ref} className={styles.root}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger}${open ? ` ${styles.open}` : ""}`}
        aria-expanded={open}
        onClick={togglePopover}
      >
        Price alert · {activeCount}
      </button>
      {open && (
        <div
          className={`${styles.popover}${mobilePlacement ? ` ${styles.mobilePopover}` : ""}`}
          style={
            mobilePlacement
              ? {
                  top: mobilePlacement.top,
                  left: mobilePlacement.left,
                  width: mobilePlacement.width,
                }
              : undefined
          }
        >
          {canAlert ? (
            <form action={create}>
              <div className={styles.row}>
                <select name="condition" defaultValue="above" aria-label="Condition">
                  <option value="above">Above</option>
                  <option value="below">Below</option>
                  <option value="crosses">Crosses</option>
                </select>
                <input
                  name="targetPrice"
                  type="number"
                  step="any"
                  min="0"
                  required
                  defaultValue={Number(price.toFixed(2))}
                  aria-label={`Alert price in ${currency}`}
                />
                <button type="submit" className={styles.set} disabled={pending}>{pending ? "…" : "SET"}</button>
              </div>
              <div className={styles.options}>
                <label><input name="repeat" type="checkbox" /> Repeat</label>
                <label><input name="inApp" type="checkbox" defaultChecked /> In-app</label>
                <label><input name="push" type="checkbox" defaultChecked /> Browser</label>
                <label><input name="email" type="checkbox" /> Email</label>
              </div>
            </form>
          ) : (
            <p>Custom alerts require <Link href="/subscribe">Premium</Link>.</p>
          )}
          {error && <p className={styles.error} role="status">{error}</p>}
          {alerts.length > 0 && (
            <ul className={styles.list}>
              {alerts.map((alert) => (
                <li key={alert.id} className={alert.triggered ? styles.triggered : ""}>
                  <span>
                    {alert.direction === "above" ? "Above" : alert.direction === "below" ? "Below" : "Crosses"}{" "}
                    {new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2 }).format(alert.price)} · {alert.status}
                  </span>
                  {alert.triggered && <button type="button" className={styles.rearm} onClick={() => rearm(alert.id)}>Re-arm</button>}
                  <button type="button" className={styles.delete} aria-label="Delete alert" onClick={() => remove(alert.id)}>×</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
