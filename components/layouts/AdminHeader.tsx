"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { AdminSession } from "@/lib/auth/session";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Fragment } from "react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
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

function crumbsFor(pathname: string, search: string): Crumb[] {
  const section = pageLabel(pathname, search);
  const record = (base: string, sectionHref: string, label: (id: string) => string): Crumb[] | null => {
    const match = pathname.match(new RegExp(`^${base}/([^/]+)$`));
    return match ? [{ label: section, href: sectionHref }, { label: label(decodeURIComponent(match[1])) }] : null;
  };
  return record("/admin/tickets", "/admin/tickets", (id) => `Ticket #${id}`)
    ?? record("/admin/barangay-insights", "/admin/barangay-insights", () => "Barangay profile")
    ?? record("/admin/focal/intake", "/admin/focal/intake", (id) => `Report #${id}`)
    ?? [{ label: section }];
}

export function AdminHeader({ session }: { session: AdminSession }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const crumbs = crumbsFor(pathname, search);
  return (
    <header className="sticky top-0 z-50 flex h-(--app-header-height) w-full shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <AdminSidebarTrigger place="navbar" />
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            {crumbs.map((crumb, index) => (
              <Fragment key={crumb.label}>
                {index > 0 && <BreadcrumbSeparator className="max-sm:hidden" />}
                {/* Phones show only the way back: "‹ Section"; the record title is the page heading. */}
                <BreadcrumbItem className={index > 0 && !crumb.href ? "min-w-0 max-sm:hidden" : "min-w-0"}>
                  {crumb.href
                    ? <BreadcrumbLink asChild className="truncate"><Link className="inline-flex items-center gap-1" href={crumb.href}><ChevronLeft aria-hidden className="size-4 sm:hidden" />{crumb.label}</Link></BreadcrumbLink>
                    : <BreadcrumbPage className="truncate text-sm font-medium text-foreground">{crumb.label}</BreadcrumbPage>}
                </BreadcrumbItem>
              </Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <ThemeToggle />
        <NotificationBell />
        <Separator className="mx-1 h-5 data-[orientation=vertical]:self-center" orientation="vertical" />
        <AdminUserMenu session={session} />
      </div>
    </header>
  );
}
