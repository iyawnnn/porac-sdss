"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, Check, CheckCheck, ChevronRight } from "lucide-react";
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
import { Hint } from "@/components/ui/tooltip";
import { AdminErrorCard } from "../shared/AdminErrorCard";
import { EmptyState } from "../shared/EmptyState";

const PAGE_LIMIT = 20;

// Two views only: everything, or what still needs attention. The type filter narrows either.
type StatusFilter = "all" | "unread";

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
  const unreadTab = useRef<HTMLButtonElement>(null);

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
      // In the Unread view the row (and its button) disappears once read, so keep focus on the page.
      if (status === "unread" && document.activeElement === trigger) unreadTab.current?.focus();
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
  const canMarkAllRead = type !== "" || nextCursor !== null || items.some((notification) => !notification.readAt);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">Updates on reports, tickets and Work Orders.</p>
        </div>
        <Button className="max-md:h-10" disabled={!canMarkAllRead || saving !== null} onClick={() => void markRead("all")} size="sm" variant="outline">
          <CheckCheck aria-hidden="true" />
          Mark all read
        </Button>
      </div>

      {actionError && <p className="text-sm text-destructive" role="alert">{actionError}</p>}
      <section aria-label="Notification history" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border px-4 pt-2 max-md:pb-2 max-md:[&_[role=combobox]]:h-10!">
          <div aria-label="Show" className="flex items-center gap-5" role="group">
            {(["all", "unread"] as const).map((view) => (
              <button
                aria-pressed={status === view}
                className={cn(
                  "-mb-px inline-flex min-h-10 cursor-pointer items-center border-b-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                  status === view ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
                disabled={loadingMore}
                key={view}
                onClick={() => setStatus(view)}
                ref={view === "unread" ? unreadTab : undefined}
                type="button"
              >
                {view === "all" ? "All" : "Unread"}
              </button>
            ))}
          </div>
          <Select disabled={loadingMore} onValueChange={(v) => setType(v === "all" ? "" : v)} value={type || "all"}>
            <SelectTrigger aria-label="Type" className="min-w-0 max-w-full md:mb-2" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent align="end">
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
            <div aria-label="Loading notifications" className="divide-y divide-border/60">
              {Array.from({ length: 6 }).map((_, i) => (
                <div className="flex items-start gap-3 px-4 py-3.5" key={i}>
                  <Skeleton className="size-8 shrink-0 rounded-full" />
                  <div className="flex flex-1 flex-col gap-2 pt-1"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-3 w-4/5" /></div>
                </div>
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            <EmptyState
              description={status === "unread" ? "Nothing is waiting for you." : "Try a different type filter."}
              icon={BellOff}
              title={status === "unread" ? "You're all caught up" : "No notifications match this filter."}
            />
          ) : (
            <ul className="divide-y divide-border/60">
              {visibleItems.map((notification) => {
                const unread = !notification.readAt;
                const Icon = ADMIN_NOTIFICATION_ICONS[notification.type] ?? Bell;
                // Same row as the header bell (NotificationBell.tsx), with room for the full message.
                const body = <>
                  <span aria-label={typeLabel(notification.type)} className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", unread ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")} role="img">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm/5 wrap-break-word", unread ? "font-semibold text-foreground" : "font-medium text-foreground/80")}>{notification.title}</span>
                    <span className="text-sm/5 wrap-break-word text-muted-foreground">{notification.message}</span>
                    <time className="mt-0.5 text-xs text-muted-foreground" dateTime={notification.createdAt} title={formatDateTime(notification.createdAt)}>{timeAgo(notification.createdAt)}</time>
                  </span>
                </>;
                return (
                  <li className={cn("group relative flex items-start transition-colors", notification.href && "hover:bg-muted/50")} key={notification.id}>
                    {/* In the left gutter, level with the title, inbox-style: it costs the message no width. */}
                    {unread && <span aria-label="Unread" className="absolute top-[1.4rem] left-1.5 size-1.5 rounded-full bg-primary" role="img" />}
                    {notification.href ? (
                      <Link className="flex min-w-0 flex-1 items-start gap-3 py-3.5 pr-2 pl-4 after:absolute after:inset-0" href={notification.href} onClick={() => { if (unread && saving !== "all" && saving !== notification.id) void markRead(notification.id); }}>
                        {body}
                      </Link>
                    ) : <div className="flex min-w-0 flex-1 items-start gap-3 py-3.5 pr-2 pl-4">{body}</div>}
                    <div className="relative flex shrink-0 items-center gap-1 self-stretch pr-2 sm:pr-3">
                      {unread && (
                        <>
                          <Hint label="Mark as read">
                            <Button
                              aria-disabled={saving !== null}
                              aria-label="Mark as read"
                              className="text-muted-foreground hover:text-foreground max-md:size-10"
                              onClick={(event) => { if (saving === null) void markRead(notification.id, event.currentTarget); }}
                              size="icon-sm"
                              variant="ghost"
                            >
                              <Check aria-hidden="true" />
                            </Button>
                          </Hint>
                        </>
                      )}
                      {notification.href && <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground/60 max-sm:hidden transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground motion-reduce:transition-none" />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {nextCursor !== null && !loading && !error && (
          <div className="flex min-h-11 justify-center border-t border-border/60 px-4 py-1">
            <Button disabled={loadingMore || saving !== null} onClick={() => void loadMore()} size="sm" variant="ghost">
              {loadingMore ? "Loading…" : "Load more"}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
