"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, CheckCheck, Inbox, MessageSquareWarning, TriangleAlert, UserCheck, Wrench, type LucideIcon } from "lucide-react";
import { useNotifications } from "@/hooks/use-notifications";
import type { AdminNotification } from "@/lib/types/admin-notifications";
import { timeAgo } from "@/lib/utils/time-ago";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// One glyph per staff notification type (lib/types/admin-notifications.ts); anything else gets the bell.
// Shared with the Notification Center so a type looks the same in both places.
export const ADMIN_NOTIFICATION_ICONS: Record<string, LucideIcon> = {
  new_citizen_report: Inbox,
  ticket_escalation: TriangleAlert,
  ticket_critical: TriangleAlert,
  ticket_disputed: MessageSquareWarning,
  work_order_assigned: UserCheck,
  work_order_created: Wrench,
};

export function notificationIcon(type: string): LucideIcon {
  return ADMIN_NOTIFICATION_ICONS[type] ?? Bell;
}

const ROW = "flex w-full cursor-pointer items-start gap-3 rounded-none px-4 py-3 text-left whitespace-normal outline-none! transition-colors duration-150 focus:bg-muted/60 focus:text-foreground";
const TEXT_ACTION = "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground outline-none! transition-colors duration-150 hover:bg-muted hover:text-foreground focus:bg-muted focus:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

function Row({ notification }: { notification: AdminNotification }) {
  const Icon = notificationIcon(notification.type);
  const unread = !notification.readAt;
  return (
    <>
      <span aria-hidden="true" className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", unread ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
        <Icon className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("text-sm/5", unread ? "font-semibold text-foreground" : "font-medium text-foreground/80")}>{notification.title}</span>
        <span className="line-clamp-2 text-sm/5 text-muted-foreground">{notification.message}</span>
        <time className="mt-0.5 text-xs text-muted-foreground" dateTime={notification.createdAt}>{timeAgo(notification.createdAt)}</time>
      </span>
      {unread && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary"><span className="sr-only">Unread</span></span>}
    </>
  );
}

export function NotificationBell() {
  const router = useRouter();
  const { items, unreadCount, loading, error, markRead, markAllRead, refresh } = useNotifications<AdminNotification>("/api/notifications");

  function handleSelect(notification: AdminNotification) {
    if (!notification.readAt) void markRead(notification.id);
    if (notification.href) router.push(notification.href);
  }

  const label = unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications";
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger aria-label={label} className="relative flex size-9 cursor-pointer items-center justify-center rounded-lg text-foreground transition-colors duration-150 hover:bg-muted">
            <Bell aria-hidden="true" className="size-4" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums ring-2 ring-background">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent sideOffset={6}>Notifications</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="flex w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl p-0" collisionPadding={16} sideOffset={8}>
        <div className="flex items-center justify-between gap-2 border-b border-border py-2 pr-2 pl-4">
          <span className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-foreground">Notifications</span>
            {unreadCount > 0 && <span className="text-xs text-muted-foreground tabular-nums">{unreadCount} unread</span>}
          </span>
          {/* Menu items, not plain buttons: Radix menus only move focus between items. */}
          {unreadCount > 0 && (
            <DropdownMenuItem className={TEXT_ACTION} onSelect={(event) => { event.preventDefault(); void markAllRead(); }}>
              <CheckCheck aria-hidden="true" />Mark all read
            </DropdownMenuItem>
          )}
        </div>
        <ScrollArea className="[&>[data-slot=scroll-area-viewport]]:max-h-[min(26rem,calc(100dvh-12rem))]">
          {loading ? (
            <div aria-busy="true" aria-label="Loading notifications" className="divide-y divide-border/60">
              {[0, 1, 2].map((i) => (
                <div className="flex gap-3 px-4 py-3" key={i}>
                  <div className="size-8 shrink-0 animate-pulse rounded-full bg-muted" />
                  <div className="flex flex-1 flex-col gap-2 pt-1"><div className="h-3.5 w-2/5 animate-pulse rounded bg-muted" /><div className="h-3 w-4/5 animate-pulse rounded bg-muted" /></div>
                </div>
              ))}
            </div>
          ) : items.length > 0 ? (
            <div className="divide-y divide-border/60">
              {items.map((notification) => (
                <DropdownMenuItem className={ROW} key={notification.id} onClick={() => handleSelect(notification)}>
                  <Row notification={notification} />
                </DropdownMenuItem>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
              <span className="mb-2 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                {error ? <TriangleAlert aria-hidden="true" className="size-5" /> : <BellOff aria-hidden="true" className="size-5" />}
              </span>
              <p className="text-sm font-medium text-foreground">{error ? "Notifications couldn't be loaded" : "You're all caught up"}</p>
              {error && (
                <DropdownMenuItem className={cn(TEXT_ACTION, "mt-1 text-foreground")} onSelect={(event) => { event.preventDefault(); void refresh(); }}>Try again</DropdownMenuItem>
              )}
            </div>
          )}
        </ScrollArea>
        <DropdownMenuItem asChild className="h-10 cursor-pointer justify-center rounded-none border-t border-border text-sm font-medium text-foreground focus:bg-muted/60">
          <Link href="/admin/notifications">View all notifications</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
