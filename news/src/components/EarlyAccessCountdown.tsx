"use client";

// Ticking countdown to an early-access story's public release. The instant
// itself comes from the server-rendered release timestamp — this component
// only re-renders the remaining time.
import { useEffect, useState } from "react";

const remaining = (target: number) => {
  const ms = target - Date.now();
  if (ms <= 0) return "any moment now";
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h`;
  }
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${Math.floor((ms % 60_000) / 1000)}s`;
};

export default function EarlyAccessCountdown({ releaseAt }: { releaseAt: string }) {
  const target = new Date(releaseAt).getTime();
  const [label, setLabel] = useState(() => remaining(target));

  useEffect(() => {
    const tick = () => setLabel(remaining(target));
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [target]);

  return (
    <span className="early-access-countdown" title={releaseAt}>
      {label}
    </span>
  );
}
