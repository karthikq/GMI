"use client";

// React Query hooks for the reader inbox. Anonymous readers are identified by
// their install id — the unguessable UUID generated when they subscribed.
import { installId } from "@/lib/pushClient";
import type { InboxItem } from "@/lib/notifications/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type InboxResponse = { items: InboxItem[]; nextCursor: string | null };
export type NotificationVersionAction = string | { id: string; version?: number };

function actionPayload(value: NotificationVersionAction) {
  return typeof value === "string" ? { id: value } : value;
}

function identityParam(): string {
  if (typeof window === "undefined") return "";
  const id = installId();
  return id ? `&anonId=${encodeURIComponent(id)}` : "";
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const notificationKeys = {
  all: ["notifications"] as const,
  unread: ["notifications", "unread"] as const,
  list: (tab: string, group?: string) => ["notifications", "list", tab, group ?? "all"] as const,
};

export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: () => fetchJson<{ count: number }>(`/api/notifications/unread-count?x=1${identityParam()}`),
    refetchInterval: 45_000,
    refetchIntervalInBackground: false,
    enabled,
  });
}

export function useInbox(params: { tab?: "all" | "unread"; group?: string; limit?: number }) {
  const qs = new URLSearchParams({ tab: params.tab ?? "all" });
  if (params.group) qs.set("group", params.group);
  if (params.limit) qs.set("limit", String(params.limit));
  return useQuery({
    queryKey: notificationKeys.list(params.tab ?? "all", params.group),
    queryFn: () => fetchJson<InboxResponse>(`/api/notifications?${qs}${identityParam()}`),
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value: NotificationVersionAction) => {
      const { id, version } = actionPayload(value);
      return fetchJson(`/api/notifications/${id}/read?x=1${identityParam()}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ version }),
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkUnread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchJson(`/api/notifications/${id}/unread?x=1${identityParam()}`, { method: "PATCH" }),
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson(`/api/notifications/read-all?x=1${identityParam()}`, { method: "PATCH" }),
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useDismissNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchJson(`/api/notifications/${id}?x=1${identityParam()}`, { method: "DELETE" }),
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

// Click = record + navigate. Returns the destination URL.
export function useRecordClick() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value: NotificationVersionAction) => {
      const { id, version } = actionPayload(value);
      return fetchJson<{ ok: boolean; url?: string }>(`/api/notifications/${id}/click?x=1${identityParam()}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ version }),
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}
