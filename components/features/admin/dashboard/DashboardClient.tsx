"use client";

import { OperationalMetricsPanels } from "./OperationalMetricsPanels";
import type { OperationalMetrics } from "@/lib/types/admin-dashboard";
import Link from "next/link";
import type { CategoryDistributionRow, CountTrendRow, DashboardDeltas, DashboardKpis, DashboardRange, DistributionRow, IncidentTrendRow, OfficePerformanceSummary as OfficePerformanceSummaryData, NeedsAttention as NeedsAttentionData } from "@/lib/types/admin-dashboard";
import type { AdminTicketRow } from "@/lib/types/admin-tickets";
import { Card } from "@/components/ui/card";
import type { ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { relativeAge } from "@/lib/utils/ui/time";
import { TABLE_HEAD_CLASS } from "../shared/tableHead";
import { StatusPill } from "../shared/StatusPill";
import { KpiCard } from "../shared/KpiCard";
import { EmptyState } from "../shared/EmptyState";
import type { DistributionChartItem } from "./DistributionChartUtils";
import { DistributionDonutChart } from "./DistributionDonutChart";
import { NeedsAttention } from "./NeedsAttention";
import { SeverityRadialChart } from "./SeverityRadialChart";

const SEP = "·";
const SEVERITY_ORDER = ["Critical", "High", "Medium", "Low"] as const;
const categoryChartConfig = {
  "category-1": { color: "var(--chart-1)" },
  "category-2": { color: "var(--chart-2)" },
  "category-3": { color: "var(--chart-3)" },
  "category-4": { color: "var(--chart-4)" },
  "category-5": { color: "var(--chart-5)" },
  "other-categories": { label: "Other categories", color: "var(--muted-foreground)" },
} satisfies ChartConfig;
const severityChartConfig = {
  critical: { label: "Critical", color: "var(--color-severity-critical)" },
  high: { label: "High", color: "var(--color-severity-high)" },
  medium: { label: "Medium", color: "var(--color-severity-medium)" },
  low: { label: "Low", color: "var(--color-severity-low)" },
} satisfies ChartConfig;

type DashboardData = { operationalMetrics: OperationalMetrics; kpis: DashboardKpis; categories: CategoryDistributionRow[]; incidentTrend: IncidentTrendRow[]; activeTicketTrend: CountTrendRow[]; pendingWorkOrderTrend: CountTrendRow[]; statusDistribution: DistributionRow[]; citizenSeverityDistribution: DistributionRow[]; officePerformanceSummary: OfficePerformanceSummaryData; needsAttention: NeedsAttentionData; deltas?: DashboardDeltas; range?: DashboardRange };

function numeric(value: number | string | null | undefined): number { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function chartKey(label: string) { return label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); }
function distributionItems(rows: DistributionRow[], labels: readonly string[]): DistributionChartItem[] { const counts = new Map(rows.map((row) => [row.label, numeric(row.count)])); return labels.map((label) => ({ key: chartKey(label), label, count: counts.get(label) ?? 0 })); }
function categoryItems(rows: CategoryDistributionRow[]): DistributionChartItem[] {
  const items = rows.map((row, index) => ({ key: `category-${index + 1}`, label: row.category, count: numeric(row.active_count) }));
  const visibleCount = items.reduce((sum, item) => sum + item.count, 0);
  const activeTotal = numeric(rows[0]?.active_total);
  return activeTotal > visibleCount ? [...items, { key: "other-categories", label: "Other categories", count: activeTotal - visibleCount }] : items;
}

function AnalyticsCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="@container min-w-0 gap-0 py-0">
      <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">{title}</h2>
      {children}
    </Card>
  );
}

function HighestPriorityActionsTable({ tickets }: { tickets: AdminTicketRow[] | null }) {
  return (
    <Card className="min-w-0 gap-0 py-0" data-testid="highest-priority-actions">
      <header className="flex min-h-12 items-center justify-between gap-3 border-b border-border px-4">
        <h2 className="text-sm font-medium">Highest Priority Actions</h2>
        <Link className="inline-flex min-h-8 items-center rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground" href="/admin/tickets?sort=op_priority_desc&status=active">View all</Link>
      </header>
      <Table className="text-[13px] sm:min-w-[36rem] sm:table-fixed">
          <TableCaption className="sr-only">Active tickets with the highest Operational Priority.</TableCaption>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead className={TABLE_HEAD_CLASS + " pl-4"} scope="col">Ticket</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " whitespace-normal text-end sm:w-24 sm:whitespace-nowrap"} scope="col"><abbr className="no-underline" title="Operational Priority">Op. Priority</abbr></TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " hidden w-36 pl-6 sm:table-cell"} scope="col">Barangay / Office</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " pr-4 sm:w-32 sm:pr-2"} scope="col">Status</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " hidden w-28 pr-4 text-end sm:table-cell"} scope="col">Age</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tickets === null ? (
              <TableRow className="hover:bg-transparent"><TableCell className="p-6 text-center text-sm text-muted-foreground" colSpan={5}>Unable to load priority actions right now.</TableCell></TableRow>
            ) : tickets.length === 0 ? (
              <TableRow className="hover:bg-transparent"><TableCell className="p-0" colSpan={5}><EmptyState className="p-6" title="No active tickets right now." /></TableCell></TableRow>
            ) : (
              tickets.map((ticket) => {
                const detailHref = `/admin/tickets/${ticket.id}`;
                return (
                  <TableRow className="hover:bg-muted/40" key={ticket.id}>
                    <TableCell className="py-2.5 pl-4 whitespace-normal">
                      <Link className="flex min-h-6 items-center font-medium leading-tight wrap-anywhere hover:text-primary hover:underline" href={detailHref} title={ticket.title ?? undefined}>{ticket.title ?? `Ticket #${ticket.id}`}</Link>
                      <div className="text-xs text-muted-foreground">Ticket <span className="font-mono">#{ticket.id}</span></div>
                      <div className="text-xs text-muted-foreground sm:hidden">
                        {ticket.barangay_name} {SEP} {ticket.assigned_office} {SEP} {relativeAge(ticket.created_at, ticket.status)}
                      </div>
                      {/* Advisory DENR-MGB Hazard Information (manuscript
                          revision Phase 4, step 4b), where Hazard Urgency used
                          to rank this card; covered categories only. */}
                      {ticket.hazard_applicability && ticket.hazard_applicability !== "not_applicable" && (
                        <div className="text-xs text-muted-foreground" data-testid={`dashboard-hazard-${ticket.id}`} title={`Hazard Information (advisory): ${ticket.hazard_summary}`}>
                          Advisory: {ticket.hazard_summary}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 text-end">
                      <span className="font-mono tabular-nums">{ticket.priority_index === null ? "—" : `${ticket.priority_index}/100`}</span>
                    </TableCell>
                    <TableCell className="hidden py-2.5 pl-6 sm:table-cell">
                      <span className="block truncate" title={ticket.barangay_name}>{ticket.barangay_name}</span>
                      <span className="block text-xs text-muted-foreground">{ticket.assigned_office}</span>
                    </TableCell>
                    <TableCell className="py-2.5 pr-4 sm:pr-2"><StatusPill status={ticket.status} /></TableCell>
                    <TableCell className="hidden py-2.5 pr-4 text-end text-xs whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">{relativeAge(ticket.created_at, ticket.status)}</TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
    </Card>
  );
}

export function DashboardClient({ initialData: data, topPriorityTickets }: { initialData: DashboardData; topPriorityTickets: AdminTicketRow[] | null }) {
  // ?? [] rather than assuming presence: an older API build simply omits these
  // fields, and KpiCard drops the sparkline instead of throwing.
  const activeTicketSeries = (data.activeTicketTrend ?? []).map((row) => ({ date: row.date, value: numeric(row.count) }));
  const pendingWorkOrderSeries = (data.pendingWorkOrderTrend ?? []).map((row) => ({ date: row.date, value: numeric(row.count) }));
  const reportSeries = data.incidentTrend.map((row) => ({ date: row.date, value: numeric(row.report_count) }));
  const categories = categoryItems(data.categories);
  const severities = distributionItems(data.citizenSeverityDistribution, SEVERITY_ORDER);
  const office = data.officePerformanceSummary.scope;

  // @container/dash: the priority/attention row splits on the content width, so it follows the
  // sidebar as well as the viewport.
  return <div className="@container/dash flex min-w-0 flex-col gap-4">
    <div>
      <h1 className="text-xl font-semibold tracking-tight">Operational Dashboard</h1>
      <p className="mt-0.5 text-sm text-muted-foreground">{office} office summary</p>
    </div>

    <div className="grid min-w-0 gap-4 sm:grid-cols-3" data-testid="dashboard-kpi-row">
      {/* Active tickets and pending work orders are levels compared with 7 days ago (replayed from
          status history); reports are a flow, so they compare the last 7 days with the 7 before. */}
      <KpiCard delta={data.deltas?.activeTickets} label="Active Tickets" meaning="lower-is-better" sparkline={activeTicketSeries} value={numeric(data.kpis.active_count).toLocaleString()} />
      <KpiCard delta={data.deltas?.pendingWorkOrders} label="Pending Work Orders" meaning="lower-is-better" sparkline={pendingWorkOrderSeries} value={numeric(data.officePerformanceSummary.pendingWorkOrders).toLocaleString()} />
      <KpiCard comparison="last 7 days vs previous 7" delta={data.deltas?.reports} label="Reports This Month" sparkline={reportSeries} value={numeric(data.kpis.reports_this_month_count).toLocaleString()} />
    </div>

    <div className="grid min-w-0 gap-4 @5xl/dash:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <HighestPriorityActionsTable tickets={topPriorityTickets} />
      <NeedsAttention
        acknowledgments={data.operationalMetrics.acknowledgments}
        data={data.needsAttention}
        flaggedReportsPending={numeric(data.officePerformanceSummary.flaggedReportsPending)}
        overdueWorkOrders={numeric(data.officePerformanceSummary.overdueWorkOrders)}
      />
    </div>

    <section aria-label="Dashboard analytics" className="grid min-w-0 gap-4 md:grid-cols-2" role="region">
      <AnalyticsCard title="Category Distribution">
        <DistributionDonutChart ariaLabel="Active ticket category distribution" centerLabel="Active tickets" config={categoryChartConfig} description="Active tickets grouped by hazard category." items={categories} />
      </AnalyticsCard>
      <AnalyticsCard title="Reports by Citizen Severity">
        <SeverityRadialChart ariaLabel="Reports by citizen severity" config={severityChartConfig} description="Citizen-selected severity in the latest 30 days; not a system score." items={severities} />
      </AnalyticsCard>
    </section>

    <OperationalMetricsPanels metrics={data.operationalMetrics} medianResolutionHours={data.kpis.median_resolution_hours_30d} />
  </div>;
}
