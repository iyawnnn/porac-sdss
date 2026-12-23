"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, MailOpenIcon } from "lucide-react";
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
  const viewTabs = useRef<Record<StatusFilter, HTMLButtonElement | null>>({ all: null, unread: null });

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

  // row: the list item whose Mark as read button asked for it; the button goes away once it is read.
  async function markRead(target: number | "all", row?: HTMLElement) {
    setSaving(target);
    setActionError(null);
    try {
      const path = target === "all" ? "read-all" : `${target}/read`;
      const res = await fetch(`/api/notifications/${path}`, { method: "POST", keepalive: true });
      if (!res.ok) throw new Error();
      // The button (and in the Unread view the row itself) disappears once read, so keep focus
      // on the page: the row's link, or the current view's tab.
      if (row) ((status === "all" && row.querySelector<HTMLElement>("a")) || viewTabs.current[status])?.focus();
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
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Notifications</h1>
        <p className="mt-1 text-sm text-muted-foreground">Updates on reports, tickets and Work Orders.</p>
      </div>

      {actionError && <p className="text-sm text-destructive" role="alert">{actionError}</p>}
      <section aria-label="Notification history" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border px-3 py-2 sm:px-4 max-md:[&_[role=combobox]]:h-10!">
          <div aria-label="Show" className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5" role="group">
            {(["all", "unread"] as const).map((view) => (
              <button
                aria-pressed={status === view}
                className="inline-flex h-7 cursor-pointer items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-background/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs max-md:h-9 motion-reduce:transition-none"
                disabled={loadingMore}
                key={view}
                onClick={() => setStatus(view)}
                ref={(element) => { viewTabs.current[view] = element; }}
                type="button"
              >
                {view === "all" ? "All" : "Unread"}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Select disabled={loadingMore} onValueChange={(v) => setType(v === "all" ? "" : v)} value={type || "all"}>
              <SelectTrigger aria-label="Type" className="min-w-0 max-w-full" size="sm"><SelectValue /></SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">All types</SelectItem>
                {ADMIN_NOTIFICATION_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>{typeLabel(t)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button className="max-md:h-10" disabled={!canMarkAllRead || saving !== null} onClick={() => void markRead("all")} size="sm" variant="ghost">
              Mark all read
            </Button>
          </div>
        </div>

        <div aria-busy={loading} aria-live="polite">
          {error ? (
            <div className="p-4">
              <AdminErrorCard message={error} onRetry={retry} title="Couldn't load notifications" />
            </div>
          ) : loading ? (
            <div aria-label="Loading notifications" className="divide-y divide-border/60">
              {Array.from({ length: 6 }).map((_, i) => (
                <div className="flex items-start gap-3 px-4 py-2.5" key={i}>
                  <Skeleton className="-mt-1 size-7 shrink-0 rounded-full" />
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
                // Inbox layout: the type in a narrow column and the incident detail (the message) as the
                // main line, one line per row from sm up; stacked on phones.
                const body = <>
                  <span aria-label={typeLabel(notification.type)} className={cn("-mt-1 flex size-7 shrink-0 items-center justify-center rounded-full", unread ? "bg-background text-foreground ring-1 ring-border" : "bg-muted text-muted-foreground")} role="img">
                    <Icon aria-hidden="true" className="size-3.5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
                    <span className={cn("min-w-0 text-[13px]/5 sm:w-40 sm:shrink-0 sm:truncate", unread ? "font-semibold text-foreground" : "text-muted-foreground")}>
                      {unread && <span className="sr-only">Unread</span>}
                      {notification.title}
                    </span>
                    <span className={cn("min-w-0 text-sm/5 wrap-break-word max-sm:line-clamp-2 sm:flex-1 sm:truncate", unread ? "font-medium text-foreground" : "text-foreground/80")} title={notification.message}>
                      {notification.message}
                    </span>
                  </span>
                  {/* With a mouse, Mark as read takes the time's place on hover or focus, so nothing moves. */}
                  <time
                    className={cn("shrink-0 text-xs/5 text-muted-foreground tabular-nums", unread && "pointer-fine:group-focus-within:invisible pointer-fine:group-hover:invisible")}
                    dateTime={notification.createdAt}
                    title={formatDateTime(notification.createdAt)}
                  >
                    {timeAgo(notification.createdAt)}
                  </time>
                </>;
                // Touch screens have no hover, so there the button stays visible beside the time.
                const rowClass = cn("flex min-w-0 flex-1 items-start gap-3 py-2.5 pl-4 pr-4", unread && "pointer-coarse:pr-14");
                return (
                  // Unread rows carry a light wash and heavier text. No colour transition: Chrome keeps a
                  // transitioning color-mix() background on the old theme's value after a theme switch.
                  <li
                    className={cn(
                      "group relative flex items-start",
                      unread && "bg-muted/50",
                      notification.href && "hover:bg-muted has-[a:focus-visible]:bg-muted",
                    )}
                    data-notification-row={notification.id}
                    key={notification.id}
                  >
                    {notification.href ? (
                      <Link
                        className={cn(rowClass, "outline-none! after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset")}
                        href={notification.href}
                        onClick={() => { if (unread && saving !== "all" && saving !== notification.id) void markRead(notification.id); }}
                      >
                        {body}
                      </Link>
                    ) : <div className={rowClass}>{body}</div>}
                    {unread && (
                      // Outside the link and above its click overlay, so pressing it never opens the target.
                      <Hint label="Mark as read" side="left">
                        <Button
                          aria-disabled={saving !== null}
                          aria-label="Mark as read"
                          className="absolute top-1 right-2 z-10 text-muted-foreground hover:bg-background hover:text-foreground pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100 pointer-coarse:top-0.5 pointer-coarse:size-9"
                          onClick={(event) => { if (saving === null) void markRead(notification.id, event.currentTarget.closest("li") ?? undefined); }}
                          size="icon-sm"
                          variant="ghost"
                        >
                          <MailOpenIcon aria-hidden="true" />
                        </Button>
                      </Hint>
                    )}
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
