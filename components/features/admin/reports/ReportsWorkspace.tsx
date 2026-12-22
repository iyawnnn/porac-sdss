"use client";

import { useEffect, useRef, useState } from "react";
import { AdditionalReportExports } from "./AdditionalReportExports";
import { ExportDownload } from "@/components/features/admin/shared/ExportDownload";
import { usePathname, useRouter } from "next/navigation";
import { DownloadIcon, PrinterIcon } from "lucide-react";
import type { DashboardSummary } from "@/app/admin/reports/page";
import type { AdminDirectoryRow } from "@/lib/types/admin-directory";
import { TICKET_CATEGORIES, ALL_TICKET_CATEGORIES, TICKET_STATUSES } from "@/lib/types/admin-ticket-constants";
import { WORK_ORDER_STATUSES, type WorkOrderStatus } from "@/lib/types/admin-work-orders";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminErrorCard } from "../shared/AdminErrorCard";

const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

interface FilterState {
  office: string; // "all" | "MEO" | "MDRRMO" — "all" only meaningful for a system admin
  dateFrom: string;
  dateTo: string;
  ticketStatus: string;
  ticketCategory: string;
  workOrderStatus: string;
  assignedAdminId: string;
}

function initialFilterState(query: Record<string, string | undefined>, sessionOffice?: string): FilterState {
  const office = query.office === "MEO" || query.office === "MDRRMO" ? query.office : (sessionOffice ?? "all");
  return {
    office,
    dateFrom: query.dateFrom ?? "",
    dateTo: query.dateTo ?? "",
    ticketStatus:
      query.status === "all" || (TICKET_STATUSES as string[]).includes(query.status ?? "") ? (query.status as string) : "all",
    ticketCategory: (ALL_TICKET_CATEGORIES as readonly string[]).includes(query.category ?? "") ? (query.category as string) : "",
    workOrderStatus: (WORK_ORDER_STATUSES as string[]).includes(query.workOrderStatus ?? "") ? (query.workOrderStatus as string) : "all",
    assignedAdminId: query.assignedAdminId ?? "",
  };
}

function buildTicketExportParams(f: FilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (f.office !== "all") params.set("office", f.office);
  if (f.ticketStatus !== "all") params.set("status", f.ticketStatus);
  if (f.ticketCategory) params.set("category", f.ticketCategory);
  if (f.dateFrom) params.set("dateFrom", f.dateFrom);
  if (f.dateTo) params.set("dateTo", f.dateTo);
  return params;
}

function buildWorkOrderExportParams(f: FilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (f.office !== "all") params.set("office", f.office);
  if (f.workOrderStatus !== "all") params.set("status", f.workOrderStatus);
  if (f.assignedAdminId) params.set("assignedAdminId", f.assignedAdminId);
  if (f.dateFrom) params.set("dateFrom", f.dateFrom);
  if (f.dateTo) params.set("dateTo", f.dateTo);
  return params;
}

// Params that appear in the URL for shareability/back-forward — kept
// deliberately small (office + date range) rather than mirroring every
// export-only filter, matching the "sync what's navigation-relevant" spirit
// of TicketsWorkspace/WorkOrdersWorkspace without duplicating their exact shape.
function buildUrlParams(f: Pick<FilterState, "office" | "dateFrom" | "dateTo">): URLSearchParams {
  const params = new URLSearchParams();
  if (f.office !== "all") params.set("office", f.office);
  if (f.dateFrom) params.set("dateFrom", f.dateFrom);
  if (f.dateTo) params.set("dateTo", f.dateTo);
  return params;
}

export function ReportsWorkspace({
  initialSummary,
  initialQuery,
  sessionOffice,
  isSystemAdmin = false,
}: {
  initialSummary: DashboardSummary;
  initialQuery: Record<string, string | undefined>;
  sessionOffice?: string;
  isSystemAdmin?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [filters, setFilters] = useState<FilterState>(() => initialFilterState(initialQuery, sessionOffice));
  const [summary, setSummary] = useState(initialSummary);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [directory, setDirectory] = useState<AdminDirectoryRow[]>([]);
  const skipSummaryFetchRef = useRef(true);

  useEffect(() => {
    const params = buildUrlParams({ office: filters.office, dateFrom: filters.dateFrom, dateTo: filters.dateTo });
    router.replace(`${pathname}${params.toString() ? `?${params.toString()}` : ""}`, { scroll: false });
  }, [filters.office, filters.dateFrom, filters.dateTo, pathname, router]);

  // Re-scores the printable summary to the selected office — the export
  // cards below don't need this refetch since they build their own URLs and
  // let the backend (the real security gate) apply resolveOfficeScope.
  useEffect(() => {
    if (!isSystemAdmin) return;
    if (skipSummaryFetchRef.current) {
      skipSummaryFetchRef.current = false;
      return;
    }
    let cancelled = false;
    setSummaryLoading(true);
    setSummaryError(null);
    const qs = filters.office !== "all" ? `?office=${filters.office}` : "";
    fetch(`/api/admin/dashboard${qs}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json();
      })
      .then((json: DashboardSummary) => {
        if (!cancelled) setSummary(json);
      })
      .catch((err) => {
        if (!cancelled) setSummaryError(err instanceof Error ? err.message : "Failed to refresh summary.");
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters.office, isSystemAdmin]);

  useEffect(() => {
    let cancelled = false;
    const officeQs = filters.office !== "all" ? `?office=${filters.office}` : "";
    fetch(`/api/admin/admins/directory${officeQs}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: AdminDirectoryRow[]) => {
        if (!cancelled) setDirectory(data);
      })
      .catch(() => {
        if (!cancelled) setDirectory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [filters.office]);

  function updateFilter(patch: Partial<FilterState>) {
    setFilters((f) => ({ ...f, ...patch }));
  }

  const ticketExportHref = `/api/admin/reports/tickets.csv?${buildTicketExportParams(filters).toString()}`;
  const workOrderExportHref = `/api/admin/reports/work-orders.csv?${buildWorkOrderExportParams(filters).toString()}`;

  const totalTickets = summary.statusDistribution.reduce((sum, r) => sum + r.count, 0);
  const perf = summary.officePerformanceSummary;
  const scopeLabel = !isSystemAdmin
    ? `${sessionOffice} office summary`
    : filters.office === "all"
      ? "City-wide summary"
      : `${filters.office} office summary`;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="space-y-0.5">
          <h1 className="text-xl font-semibold tracking-tight">Reports & Exports</h1>
          <p className="text-sm text-muted-foreground">Download office data as CSV or print an operational summary.</p>
        </div>
        <Button className="max-md:min-h-10" onClick={() => window.print()} size="sm" variant="outline">
          <PrinterIcon />
          Print summary
        </Button>
      </div>

      <Card className="gap-0 py-0 print:hidden">
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-2">
          <h2 className="text-sm font-medium">Ticket and work order filters</h2>
          <p className="text-xs text-muted-foreground">Date range applies to both exports below</p>
        </header>
        <div className="flex flex-wrap items-end gap-3 px-4 py-3">
          {isSystemAdmin ? (
            <div className="space-y-1">
              <p className="text-xs font-medium">Office</p>
              <Select onValueChange={(v) => updateFilter({ office: v, assignedAdminId: "" })} value={filters.office}>
                <SelectTrigger aria-label="Office" className="h-9 w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All offices</SelectItem>
                  <SelectItem value="MEO">MEO</SelectItem>
                  <SelectItem value="MDRRMO">MDRRMO</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : (
            <span aria-label="Office" className="flex items-center text-sm text-muted-foreground max-sm:w-full sm:h-9">My Office: {sessionOffice}</span>
          )}
          <div className="space-y-1">
            <label className="block text-xs font-medium" htmlFor="reports-date-from">From date</label>
            <Input
              className="h-9 w-36 max-md:h-10"
              id="reports-date-from"
              onChange={(e) => updateFilter({ dateFrom: e.target.value })}
              type="date"
              value={filters.dateFrom}
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium" htmlFor="reports-date-to">To date</label>
            <Input
              className="h-9 w-36 max-md:h-10"
              id="reports-date-to"
              onChange={(e) => updateFilter({ dateTo: e.target.value })}
              type="date"
              value={filters.dateTo}
            />
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 print:hidden">
        <Card className="min-w-0 gap-0 py-0">
          <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Ticket Export</h2>
          <div className="flex flex-1 flex-col gap-3 px-4 py-3">
            <div className="grid gap-3 sm:grid-cols-2 md:max-xl:grid-cols-1">
              <div className="min-w-0 space-y-1">
                <label className="block text-xs font-medium" htmlFor="ticket-status">Ticket status</label>
                <Select onValueChange={(v) => updateFilter({ ticketStatus: v })} value={filters.ticketStatus}>
                  <SelectTrigger id="ticket-status" aria-label="Ticket status" className="h-9 w-full min-w-0 max-md:min-h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="active">Active / Open</SelectItem>
                    {TICKET_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1">
                <label className="block text-xs font-medium" htmlFor="ticket-category">Ticket category</label>
                <Select onValueChange={(v) => updateFilter({ ticketCategory: v === "all" ? "" : v })} value={filters.ticketCategory || "all"}>
                  <SelectTrigger id="ticket-category" aria-label="Ticket category" className="h-9 w-full min-w-0 max-md:min-h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {TICKET_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <ExportDownload className="self-start max-md:min-h-10" href={ticketExportHref}>
              <DownloadIcon />
              Export Tickets CSV
            </ExportDownload>
          </div>
        </Card>

        <Card className="min-w-0 gap-0 py-0">
          <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Work Order Export</h2>
          <div className="flex flex-1 flex-col gap-3 px-4 py-3">
            <div className="grid gap-3 sm:grid-cols-2 md:max-xl:grid-cols-1">
              <div className="min-w-0 space-y-1">
                <label className="block text-xs font-medium" htmlFor="work-order-status">Work order status</label>
                <Select onValueChange={(v) => updateFilter({ workOrderStatus: v })} value={filters.workOrderStatus}>
                  <SelectTrigger id="work-order-status" aria-label="Work order status" className="h-9 w-full min-w-0 max-md:min-h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    {WORK_ORDER_STATUSES.map((s) => <SelectItem key={s} value={s}>{WORK_ORDER_STATUS_LABELS[s]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1">
                <label className="block text-xs font-medium" htmlFor="assigned-admin">Assigned admin</label>
                <Select onValueChange={(v) => updateFilter({ assignedAdminId: v === "all" ? "" : v })} value={filters.assignedAdminId || "all"}>
                  <SelectTrigger id="assigned-admin" aria-label="Assigned admin" className="h-9 w-full min-w-0 max-md:min-h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All assignees</SelectItem>
                    {directory.map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <ExportDownload className="self-start max-md:min-h-10" href={workOrderExportHref}>
              <DownloadIcon />
              Export Work Orders CSV
            </ExportDownload>
          </div>
        </Card>
      </div>

      <AdditionalReportExports />

      <Card aria-label="Printable operational summary" className="gap-0 py-0 print:break-inside-avoid" role="region">
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 border-b border-border px-4 py-2">
          <h2 className="text-sm font-medium">Operational Summary</h2>
          <p aria-live="polite" className="text-xs text-muted-foreground">{scopeLabel}{summaryLoading ? " (refreshing…)" : ""}</p>
        </header>
        {summaryError ? (
          <div className="p-4"><AdminErrorCard message={summaryError} title="Couldn't refresh summary" /></div>
        ) : (
          <dl aria-busy={summaryLoading} className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
            <SummaryTile label="Total Tickets" value={totalTickets} />
            <SummaryTile label="Active Tickets" value={summary.kpis.active_count} />
            <SummaryTile label="Pending Work Orders" value={perf.pendingWorkOrders} />
            <SummaryTile label="In-Progress Work Orders" value={perf.inProgressWorkOrders} />
            <SummaryTile label="Overdue Work Orders" value={perf.overdueWorkOrders} />
            <SummaryTile label="Completed This Week" value={perf.completedWorkOrdersThisWeek} />
            <SummaryTile label="Pending Flagged Reports" value={perf.flaggedReportsPending} />
          </dl>
        )}
      </Card>
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="space-y-1 bg-card px-4 py-3 last:col-span-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
    </div>
  );
}
