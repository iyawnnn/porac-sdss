"use client";

import { OperationalMetricsPanels } from "./OperationalMetricsPanels";
import type { OperationalMetrics } from "@/lib/types/admin-dashboard";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { DASHBOARD_RANGES, type CategoryDistributionRow, type CountTrendRow, type DashboardDeltas, type DashboardKpis, type DashboardRange, type DistributionRow, type IncidentTrendRow, type OfficePerformanceSummary as OfficePerformanceSummaryData, type NeedsAttention as NeedsAttentionData } from "@/lib/types/admin-dashboard";
import type { AdminTicketRow } from "@/lib/types/admin-tickets";
import { useIsMobile } from "@/hooks/use-mobile";
import { Card } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { relativeAge } from "@/lib/utils/ui/time";
import { TABLE_HEAD_CLASS } from "../shared/tableHead";
import { StatusPill } from "../shared/StatusPill";
import { KpiCard } from "../shared/KpiCard";
import { EmptyState } from "../shared/EmptyState";
import type { DistributionChartItem } from "./DistributionChartUtils";
import { DistributionDonutChart } from "./DistributionDonutChart";
import { MapPresets } from "./MapPresets";
import { NeedsAttention } from "./NeedsAttention";
import { OfficePerformanceSummary } from "./OfficePerformanceSummary";
import { SeverityRadialChart } from "./SeverityRadialChart";

const SEP = "·";
const STATUS_ORDER = ["Reported", "Under Review", "In Progress", "Resolved", "Rejected"] as const;
const SEVERITY_ORDER = ["Critical", "High", "Medium", "Low"] as const;
// Neutral by design — see the --chart-* block in app/globals.css for why the
// trend series does not use brand orange (or the legacy brand blue it read
// before): brand is chrome, never data.
const trendChartConfig = { reports: { label: "Submitted reports", color: "var(--chart-bar-peak)" } } satisfies ChartConfig;
const categoryChartConfig = {
  "category-1": { color: "var(--chart-1)" },
  "category-2": { color: "var(--chart-2)" },
  "category-3": { color: "var(--chart-3)" },
  "category-4": { color: "var(--chart-4)" },
  "category-5": { color: "var(--chart-5)" },
  "other-categories": { label: "Other categories", color: "var(--muted-foreground)" },
} satisfies ChartConfig;
const statusChartConfig = {
  reported: { label: "Reported", color: "var(--color-lifecycle-reported)" },
  "under-review": { label: "Under Review", color: "var(--color-lifecycle-under-review)" },
  "in-progress": { label: "In Progress", color: "var(--color-lifecycle-in-progress)" },
  resolved: { label: "Resolved", color: "var(--color-lifecycle-resolved)" },
  rejected: { label: "Rejected", color: "var(--color-lifecycle-rejected)" },
} satisfies ChartConfig;
const severityChartConfig = {
  critical: { label: "Critical", color: "var(--color-severity-critical)" },
  high: { label: "High", color: "var(--color-severity-high)" },
  medium: { label: "Medium", color: "var(--color-severity-medium)" },
  low: { label: "Low", color: "var(--color-severity-low)" },
} satisfies ChartConfig;

type DashboardData = { operationalMetrics: OperationalMetrics; kpis: DashboardKpis; categories: CategoryDistributionRow[]; incidentTrend: IncidentTrendRow[]; activeTicketTrend: CountTrendRow[]; pendingWorkOrderTrend: CountTrendRow[]; statusDistribution: DistributionRow[]; citizenSeverityDistribution: DistributionRow[]; officePerformanceSummary: OfficePerformanceSummaryData; needsAttention: NeedsAttentionData; deltas?: DashboardDeltas; range?: DashboardRange };

function numeric(value: number | string | null | undefined): number { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function formatShortDate(value: string): string { const date = new Date(value + "T00:00:00"); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
function formatLongDate(value: string): string { const date = new Date(value + "T00:00:00"); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }); }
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

// Dark charcoal pill, matching the approved reference composition. Uses the
// charcoal --chart-bar-peak rather than a surface token because it floats
// over the bars and needs to out-contrast them, not sit beside them.
function IncidentTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload?: { date: string; reports: number } }> }) { const row = payload?.[0]?.payload; if (!active || !row) return null; return <div data-testid="incident-chart-tooltip" className="flex items-center gap-2 rounded-md bg-[var(--chart-bar-peak)] px-2.5 py-1.5 text-xs text-white shadow-lg"><span className="text-white/70">{formatLongDate(row.date)}</span><strong className="font-mono text-sm font-semibold tabular-nums text-white">{numeric(row.reports).toLocaleString()}</strong></div>; }
function RangeControl({ range, isUpdating, onChange }: { range: DashboardRange; isUpdating: boolean; onChange: (range: DashboardRange) => void }) {
  return (
    <Select
      disabled={isUpdating}
      onValueChange={(value) => { const nextRange = Number(value); if (DASHBOARD_RANGES.includes(nextRange as DashboardRange)) onChange(nextRange as DashboardRange); }}
      value={String(range)}
    >
      <SelectTrigger aria-label="Incident report date range" className="w-36 max-md:min-h-10" size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {DASHBOARD_RANGES.map((days) => <SelectItem key={days} value={String(days)}>Last {days} days</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function HighestPriorityActionsTable({ tickets }: { tickets: AdminTicketRow[] | null }) {
  return (
    <Card className="min-w-0 gap-0 py-0" data-testid="highest-priority-actions">
      <header className="flex min-h-12 items-center justify-between gap-3 border-b border-border px-4">
        <h2 className="text-sm font-medium">Highest Priority Actions</h2>
        <Link className="inline-flex min-h-8 items-center rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground" href="/admin/tickets?sort=op_priority_desc&status=active">View all</Link>
      </header>
      <Table className="text-[13px] sm:min-w-[36rem]">
          <TableCaption className="sr-only">Active tickets with the highest Operational Priority.</TableCaption>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead className={TABLE_HEAD_CLASS + " pl-4"} scope="col">Ticket</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " whitespace-normal"} scope="col">Op. Priority</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " hidden sm:table-cell"} scope="col">Barangay / Office</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " pr-4 sm:pr-2"} scope="col">Status</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " hidden pr-4 text-end sm:table-cell"} scope="col">Age</TableHead>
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
                    <TableCell className="max-w-56 py-2.5 pl-4 whitespace-normal">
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
                    <TableCell className="py-2.5">
                      <span className="font-mono tabular-nums">{ticket.priority_index === null ? "—" : `${ticket.priority_index}/100`}</span>
                    </TableCell>
                    <TableCell className="hidden max-w-40 py-2.5 sm:table-cell">
                      <span className="block truncate" title={ticket.barangay_name}>{ticket.barangay_name}</span>
                      <span className="block text-xs text-muted-foreground">{ticket.assigned_office}</span>
                    </TableCell>
                    <TableCell className="py-2.5 pr-4 sm:pr-2"><StatusPill status={ticket.status} /></TableCell>
                    <TableCell className="hidden py-2.5 pr-4 text-end text-xs text-muted-foreground sm:table-cell">{relativeAge(ticket.created_at, ticket.status)}</TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
    </Card>
  );
}

export function DashboardClient({ initialData, topPriorityTickets }: { initialData: DashboardData; topPriorityTickets: AdminTicketRow[] | null }) {
  const [data, setData] = useState(initialData);
  const [range, setRange] = useState<DashboardRange>(initialData.range ?? 30);
  const [isUpdating, setIsUpdating] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const trend = data.incidentTrend.map((row) => ({ date: row.date, reports: numeric(row.report_count) }));
  const reportsInRange = trend.reduce((sum, row) => sum + row.reports, 0);
  const isMobile = useIsMobile();
  // Peak drives both the charcoal accent bar and the dashed reference line.
  // Guarded at 0 so an all-zero range (a legitimate state — see the zero-total
  // dashboard spec) highlights nothing instead of painting every bar dark.
  const peakReports = trend.reduce((max, row) => Math.max(max, row.reports), 0);
  // ?? [] rather than assuming presence: an older API build (or a partial
  // deploy where the UI ships ahead of the NestJS side) simply omits these
  // fields, and KpiCard drops the sparkline instead of throwing.
  const activeTicketSeries = (data.activeTicketTrend ?? []).map((row) => ({ date: row.date, value: numeric(row.count) }));
  const pendingWorkOrderSeries = (data.pendingWorkOrderTrend ?? []).map((row) => ({ date: row.date, value: numeric(row.count) }));
  const reportSeries = trend.map((row) => ({ date: row.date, value: row.reports }));
  const categories = categoryItems(data.categories);
  const statuses = distributionItems(data.statusDistribution, STATUS_ORDER);
  const severities = distributionItems(data.citizenSeverityDistribution, SEVERITY_ORDER);
  const office = data.officePerformanceSummary.scope;
  async function updateRange(nextRange: DashboardRange) {
    if (nextRange === range || isUpdating) return;
    setIsUpdating(true);
    setRangeError(null);
    try {
      const response = await fetch("/api/admin/dashboard?range=" + nextRange, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const nextData = await response.json() as DashboardData;
      setData(nextData);
      setRange(nextRange);
    } catch {
      setRangeError("Unable to update the incident report range. Showing the previous range.");
    } finally {
      setIsUpdating(false);
    }
  }

  return <div className="flex min-w-0 flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Operational Dashboard</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">{office} office summary</p>
      </div>
      <RangeControl isUpdating={isUpdating} onChange={updateRange} range={range} />
    </div>

    <div className="grid min-w-0 gap-4 dashboard:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
      <NeedsAttention
        acknowledgments={data.operationalMetrics.acknowledgments}
        data={data.needsAttention}
        flaggedReportsPending={numeric(data.officePerformanceSummary.flaggedReportsPending)}
        overdueWorkOrders={numeric(data.officePerformanceSummary.overdueWorkOrders)}
      />
      <HighestPriorityActionsTable tickets={topPriorityTickets} />
    </div>

    <div className="grid min-w-0 gap-3 sm:grid-cols-3" data-testid="dashboard-kpi-row">
      <KpiCard delta={data.deltas?.activeTickets} label="Active Tickets" sparkline={activeTicketSeries} value={numeric(data.kpis.active_count).toLocaleString()} />
      <KpiCard delta={data.deltas?.pendingWorkOrders} label="Pending Work Orders" sparkline={pendingWorkOrderSeries} value={numeric(data.officePerformanceSummary.pendingWorkOrders).toLocaleString()} />
      <KpiCard delta={data.deltas?.reports} label="Reports This Month" sparkline={reportSeries} value={numeric(data.kpis.reports_this_month_count).toLocaleString()} />
    </div>

    <Card className="min-w-0 gap-0 py-0">
      <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 border-b border-border px-4 py-2">
        <h2 className="text-sm font-medium">Incident Reports Over Time</h2>
        <p aria-live="polite" className="text-sm text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">{reportsInRange.toLocaleString()}</span> reports in the last {range} days
        </p>
      </header>
      <div aria-busy={isUpdating} className="px-4 py-3">
            <p className="sr-only" id="incident-chart-description">Submitted citizen reports by calendar date for the last {range} days. Missing dates are shown as zero.</p>
            <ChartContainer aria-describedby="incident-chart-description" aria-label={"Submitted citizen reports over the last " + range + " days"} className="mt-2 h-60 min-h-60 w-full sm:h-64" config={trendChartConfig} data-testid="incident-trend-chart" role="img"><BarChart accessibilityLayer data={trend} margin={{ left: 8, right: 8, top: 8 }}><CartesianGrid horizontal stroke="var(--chart-grid)" vertical={false} /><XAxis axisLine={false} dataKey="date" minTickGap={range === 90 ? 42 : 28} tick={{ fill: "var(--chart-axis-text)", fontSize: 11 }} tickCount={isMobile ? 4 : range === 90 ? 6 : 7} tickFormatter={formatShortDate} tickLine={false} tickMargin={8} /><YAxis axisLine={false} orientation="right" tick={{ fill: "var(--chart-axis-text)", fontSize: 11 }} tickLine={false} tickMargin={4} width={40} /><ChartTooltip content={<IncidentTooltip />} cursor={false} wrapperStyle={{ outline: "none" }} />{peakReports > 0 && <ReferenceLine ifOverflow="extendDomain" stroke="var(--chart-reference)" strokeDasharray="4 4" y={peakReports} />}<Bar dataKey="reports" isAnimationActive={false} name="Submitted reports" radius={[4, 4, 0, 0]}>{trend.map((row) => <Cell fill={row.reports === peakReports && peakReports > 0 ? "var(--chart-bar-peak)" : "var(--chart-bar)"} key={row.date} />)}</Bar></BarChart></ChartContainer>
        <p className="mt-2 text-xs text-muted-foreground">Daily submitted reports {SEP} Missing dates shown as zero</p>
      </div>
      <p role="status" className={rangeError ? "px-4 pb-3 text-sm text-destructive" : "sr-only"}>{rangeError ?? (isUpdating ? "Updating report range." : "")}</p>
    </Card>

      <section aria-label="Dashboard analytics" className="grid min-w-0 gap-4 md:grid-cols-3" role="region">
        <AnalyticsCard title="Category Distribution">
          <DistributionDonutChart ariaLabel="Active ticket category distribution" config={categoryChartConfig} description="Active tickets grouped by hazard category." items={categories} size="compact" className="justify-start" />
        </AnalyticsCard>
        <AnalyticsCard title="Ticket Status Distribution">
          <DistributionDonutChart ariaLabel="Ticket status distribution" config={statusChartConfig} description="All tickets grouped by lifecycle status." items={statuses} size="compact" className="justify-start" />
        </AnalyticsCard>
        <AnalyticsCard title="Reports by Citizen Severity">
          <SeverityRadialChart ariaLabel="Reports by citizen severity" config={severityChartConfig} description="Citizen-selected severity in the latest 30 days; not a system score." items={severities} />
        </AnalyticsCard>
      </section>

    <OperationalMetricsPanels metrics={data.operationalMetrics} medianResolutionHours={data.kpis.median_resolution_hours_30d} />
    <div className="grid min-w-0 gap-4 dashboard:grid-cols-2">
      <OfficePerformanceSummary summary={data.officePerformanceSummary} />
      <Card className="gap-0 py-0">
        <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Map Presets</h2>
        <div className="p-4"><MapPresets office={office} /></div>
      </Card>
    </div>
  </div>;
}
