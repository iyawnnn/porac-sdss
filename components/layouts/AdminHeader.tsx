"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { AdminSession } from "@/lib/auth/session";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { Hint } from "@/components/ui/tooltip";
import { AdminSidebarTrigger } from "@/components/layouts/AdminSidebarTrigger";
import { AdminUserMenu } from "@/components/layouts/AdminUserMenu";
import { ThemeToggle } from "@/components/layouts/ThemeToggle";
import { NotificationBell } from "@/components/layouts/NotificationBell";

function pageLabel(pathname: string, search: string): string {
  if (pathname.startsWith("/admin/focal/intake")) {
    return search === "flagged=true" ? "Flagged Reports" : "Intake Queue";
  }
  if (pathname === "/admin/focal") return "Dashboard";
  if (pathname === "/admin/focal/map") return "Interactive Map";
  if (pathname.startsWith("/admin/tickets")) return "Ticket Queue";
  if (pathname.startsWith("/admin/map")) return "Interactive Map";
  if (pathname.startsWith("/admin/barangay-insights")) return "Barangay Insights";
  if (pathname.startsWith("/admin/work-orders")) return "Work Orders";
  if (pathname.startsWith("/admin/reports")) return "Reports & Exports";
  if (pathname.startsWith("/admin/notifications")) return "Notifications";
  if (pathname.startsWith("/admin/flagged")) return "Flagged Reports";
  if (pathname.startsWith("/admin/admins")) return "Admin Management";
  if (pathname.startsWith("/admin/activity-log")) return "Activity Log";
  if (pathname.startsWith("/admin/account")) return "Account & Security";
  return "Dashboard";
}

// Section pages show their own name; record pages (one ticket, one barangay, one intake report)
// lead back to the list they came from, so staff always know where they are and how to return.
interface Crumb { label: string; href?: string }

function crumbsFor(pathname: string, search: string, from: string | null): Crumb[] {
  const section = pageLabel(pathname, search);
  // A ticket opened from the queue returns to the same filtered view. Only a same-origin queue URL
  // is trusted, never an arbitrary `from` value.
  const queueHref = from?.startsWith("/admin/tickets?") ? from : "/admin/tickets";
  const record = (base: string, sectionHref: string, label: (id: string) => string): Crumb[] | null => {
    const match = pathname.match(new RegExp(`^${base}/([^/]+)$`));
    return match ? [{ label: section, href: sectionHref }, { label: label(decodeURIComponent(match[1])) }] : null;
  };
  return record("/admin/tickets", queueHref, (id) => `Ticket #${id}`)
    ?? record("/admin/barangay-insights", "/admin/barangay-insights", () => "Barangay profile")
    ?? record("/admin/focal/intake", "/admin/focal/intake", (id) => `Report #${id}`)
    ?? [{ label: section }];
}

export function AdminHeader({ session }: { session: AdminSession }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const crumbs = crumbsFor(pathname, search, searchParams.get("from"));
  const parent = crumbs.length > 1 ? crumbs[0] : null;
  const title = crumbs[crumbs.length - 1].label;
  return (
    // Phones: one row, title after the menu button. From md: three columns with equal outer tracks,
    // so the title sits at the true centre of the content header whether the sidebar is open or not.
    <header className="sticky top-0 z-50 flex h-(--app-header-height) w-full shrink-0 items-center gap-2 border-b border-border bg-background px-4 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-3 md:px-6">
      <div className="flex min-w-0 items-center gap-1">
        <AdminSidebarTrigger place="navbar" />
        {parent?.href && (
          <Hint label={`Back to ${parent.label}`}><Link
            aria-label={`Back to ${parent.label}`}
            className="inline-flex h-8 min-w-0 items-center gap-1 rounded-md px-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            href={parent.href}
          >
            <ChevronLeft aria-hidden className="size-4 shrink-0" />
            <span className="truncate max-sm:sr-only">{parent.label}</span>
          </Link></Hint>
        )}
      </div>
      <p className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight text-foreground md:max-w-[min(32rem,40vw)] md:text-center">{title}</p>
      <div className="flex shrink-0 items-center justify-end gap-2 md:justify-self-end">
        <Hint label="Switch theme"><ThemeToggle /></Hint>
        <NotificationBell />
        <Separator className="mx-1 h-5 data-[orientation=vertical]:self-center" orientation="vertical" />
        <AdminUserMenu session={session} />
      </div>
    </header>
  );
}
