"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import styles from "./NotificationToast.module.css";

type Item = { id: string; title: string; body?: string; url?: string; createdAt: string };

export default function NotificationToast({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const [item, setItem] = useState<Item | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    let lastSeen = "";
    const poll = async () => {
      try {
        const res = await fetch("/api/notifications?tab=unread&limit=1", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json() as { items?: Item[] };
        const next = data.items?.[0];
        if (active && next && next.id !== lastSeen) {
          lastSeen = next.id;
          setItem(next);
        }
      } catch {}
    };
    poll();
    const timer = window.setInterval(poll, 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [signedIn]);

  useEffect(() => {
    if (!item) return;
    const timer = window.setTimeout(() => setItem(null), 8_000);
    return () => window.clearTimeout(timer);
  }, [item]);

  if (!item) return null;
  return (
    <div
      className={styles.toast}
      role="status"
      onClick={() => router.push(item.url ?? "/markets")}
    >
      <strong>{item.title}</strong>
      {item.body && <span>{item.body}</span>}
      <button
        type="button"
        className={styles.close}
        aria-label="Dismiss notification"
        onClick={(event) => {
          event.stopPropagation();
          setItem(null);
        }}
      >
        ×
      </button>
    </div>
  );
}
