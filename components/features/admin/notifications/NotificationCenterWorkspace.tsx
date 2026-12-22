"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, Check, CheckCheck } from "lucide-react";
import {
  ADMIN_NOTIFICATION_TYPES,
  ADMIN_NOTIFICATION_TYPE_LABELS,
  type AdminNotification,
  type NotificationListResponse,
} from "@/lib/types/admin-notifications";
import { broadcastNotificationsUpdated, NOTIFICATIONS_UPDATED_EVENT } from "@/lib/notifications-events";
import { timeAgo } from "@/lib/utils/time-ago";
import { cn } from "@/lib/utils";
import { ADMIN_NOTIFICATION_ICONS } from "@/components/layouts/NotificationBell";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminErrorCard } from "../shared/AdminErrorCard";
import { EmptyState } from "../shared/EmptyState";

const PAGE_LIMIT = 20;

type StatusFilter = "all" | "unread" | "read";

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function typeLabel(type: string): string {
  return (ADMIN_NOTIFICATION_TYPE_LABELS as Record<string, string>)[type] ?? type;
}

function buildParams(status: StatusFilter, type: string, before?: number): URLSearchParams {
  const params = new URLSearchParams();
  params.set("limit", String(PAGE_LIMIT));
  if (status !== "all") params.set("status", status);
  if (type) params.set("type", type);
  if (before) params.set("before", String(before));
  return params;
}

export function NotificationCenterWorkspace({
  initialData,
  initialStatus,
  initialType,
}: {
  initialData: NotificationListResponse;
  initialStatus: StatusFilter;
  initialType: string;
}) {
  const router = useRouter();

  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [type, setType] = useState(initialType);
  const [items, setItems] = useState<AdminNotification[]>(initialData.items);
  const [nextCursor, setNextCursor] = useState<number | null>(initialData.nextCursor);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState<number | "all" | null>(null);
  const [refetchNonce, setRefetchNonce] = useState(0);
  const skipFetchRef = useRef(true);
  const publishingUpdate = useRef(false);
  const moreRequest = useRef<AbortController | null>(null);
  const statusTrigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function refreshFromBell() {
      if (!publishingUpdate.current) setRefetchNonce((n) => n + 1);
    }
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, refreshFromBell);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, refreshFromBell);
  }, []);

  useEffect(() => {
    const urlParams = new URLSearchParams();
    if (status !== "all") urlParams.set("status", status);
    if (type) urlParams.set("type", type);
    router.replace(`/admin/notifications${urlParams.toString() ? `?${urlParams.toString()}` : ""}`, { scroll: false });
  }, [status, type, router]);

  // Filter changes re-fetch page 1; "Load more" appends instead (handled in
  // loadMore below), so this effect only ever runs on status/type/retry.
  useEffect(() => {
    if (skipFetchRef.current) {
      skipFetchRef.current = false;
      return () => moreRequest.current?.abort();
    }
    const params = buildParams(status, type);
    let cancelled = false;
    moreRequest.current?.abort();
    setLoadingMore(false);
    setLoading(true);
    setError(null);
    fetch(`/api/notifications?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json();
      })
      .then((json: NotificationListResponse) => {
        if (cancelled) return;
        setItems(json.items);
        setNextCursor(json.nextCursor);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load notifications.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      moreRequest.current?.abort();
    };
  }, [status, type, refetchNonce]);

  function retry() {
    setRefetchNonce((n) => n + 1);
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    const controller = new AbortController();
    moreRequest.current = controller;
    setLoadingMore(true);
    setError(null);
    try {
      const params = buildParams(status, type, nextCursor);
      const res = await fetch(`/api/notifications?${params.toString()}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const json: NotificationListResponse = await res.json();
      if (!controller.signal.aborted) {
        setItems((prev) => [...prev, ...json.items]);
        setNextCursor(json.nextCursor);
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Failed to load more notifications.");
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
      if (moreRequest.current === controller) moreRequest.current = null;
    }
  }

  async function markRead(target: number | "all", trigger?: HTMLButtonElement) {
    setSaving(target);
    setActionError(null);
    try {
      const path = target === "all" ? "read-all" : `${target}/read`;
      const res = await fetch(`/api/notifications/${path}`, { method: "POST", keepalive: true });
      if (!res.ok) throw new Error();
      if (status === "unread" && document.activeElement === trigger) statusTrigger.current?.focus();
      const readAt = new Date().toISOString();
      setItems((prev) => prev.map((n) => !n.readAt && (target === "all" || n.id === target) ? { ...n, readAt } : n));
      publishingUpdate.current = true;
      broadcastNotificationsUpdated();
      publishingUpdate.current = false;
    } catch {
      setActionError("Couldn't mark notifications as read. Try again.");
    } finally {
      setSaving(null);
    }
  }

  const visibleItems = status === "unread" ? items.filter((n) => !n.readAt) : items;
  const canMarkAllRead = status === "read" || type !== "" || nextCursor !== null || items.some((notification) => !notification.readAt);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Notifications</h1>
        <Button className="min-h-10 md:min-h-0" disabled={!canMarkAllRead || saving !== null} onClick={() => void markRead("all")} size="sm" variant="outline">
          <CheckCheck aria-hidden="true" />
          Mark all read
        </Button>
      </div>

      {actionError && <p className="text-sm text-destructive" role="alert">{actionError}</p>}
      <section aria-label="Notification history" className="min-w-0 rounded-xl border border-border bg-card">
        <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-border px-4 py-2 max-md:[&_[role=combobox]]:h-10!">
          <Select disabled={loadingMore} onValueChange={(v) => setStatus(v as StatusFilter)} value={status}>
            <SelectTrigger aria-label="Status" ref={statusTrigger} size="sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="unread">Unread</SelectItem>
              <SelectItem value="read">Read</SelectItem>
            </SelectContent>
          </Select>
          <Select disabled={loadingMore} onValueChange={(v) => setType(v === "all" ? "" : v)} value={type || "all"}>
            <SelectTrigger aria-label="Type" className="min-w-0 max-w-full" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {ADMIN_NOTIFICATION_TYPES.map((t) => (
                <SelectItem key={t} value={t}>{typeLabel(t)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div aria-busy={loading} aria-live="polite">
          {error ? (
            <div className="p-4">
              <AdminErrorCard message={error} onRetry={retry} title="Couldn't load notifications" />
            </div>
          ) : loading ? (
            <div aria-label="Loading notifications" className="divide-y divide-border">
              {Array.from({ length: 6 }).map((_, i) => (
                <div className="flex items-start gap-3 px-4 py-3" key={i}>
                  <Skeleton className="size-7 shrink-0 rounded-lg" />
                  <div className="flex flex-1 flex-col gap-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-4 w-3/5" /></div>
                </div>
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            <EmptyState description="Try a different status or type filter." icon={BellOff} title="No notifications match this filter." />
          ) : (
            <ul className="divide-y divide-border">
              {visibleItems.map((notification) => {
                const unread = !notification.readAt;
                const Icon = ADMIN_NOTIFICATION_ICONS[notification.type] ?? Bell;
                const body = <>
                  <span aria-label={typeLabel(notification.type)} className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg", unread ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")} role="img">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm/5 wrap-break-word", unread ? "font-semibold" : "font-medium")}>{notification.title}</span>
                    <span className="text-sm/5 wrap-break-word text-muted-foreground">{notification.message}</span>
                    <time className="text-xs text-muted-foreground" dateTime={notification.createdAt} title={formatDateTime(notification.createdAt)}>{timeAgo(notification.createdAt)}</time>
                  </span>
                </>;
                return (
                  <li className={cn("relative flex items-center", notification.href && "hover:bg-muted/40")} key={notification.id}>
                    {notification.href ? (
                      <Link className="flex min-w-0 flex-1 items-start gap-3 rounded-md py-3 pr-2 pl-4 after:absolute after:inset-0" href={notification.href} onClick={() => { if (unread && saving !== "all" && saving !== notification.id) void markRead(notification.id); }}>
                        {body}
                      </Link>
                    ) : <div className="flex min-w-0 flex-1 items-start gap-3 py-3 pr-2 pl-4">{body}</div>}
                    <div className="relative mr-2 flex w-15 shrink-0 items-center justify-end gap-1">
                      {unread && <span aria-label="Unread" className="size-1.5 shrink-0 rounded-full bg-primary" role="img" />}
                      <Button
                        aria-disabled={!unread || saving !== null}
                        aria-label={unread ? "Mark as read" : "Read"}
                        className={cn("max-md:size-10", !unread && "text-muted-foreground/60")}
                        onClick={(event) => { if (unread && saving === null) void markRead(notification.id, event.currentTarget); }}
                        size="icon-sm"
                        tabIndex={unread ? undefined : -1}
                        title={unread ? "Mark as read" : "Read"}
                        variant="ghost"
                      >
                        <Check aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {nextCursor !== null && !loading && !error && (
          <div className="flex min-h-11 justify-center border-t border-border px-4 py-1">
            <Button disabled={loadingMore || saving !== null} onClick={() => void loadMore()} size="sm" variant="ghost">
              {loadingMore ? "Loading..." : "Load more"}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
