"use client";

import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { AlertCircleIcon, RotateCwIcon } from "lucide-react";
import { DASHBOARD_RANGES, type DashboardRange, type DistributionRow, type IncidentTrendRow } from "@/lib/types/admin-dashboard";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { DistributionDonutChart } from "../dashboard/DistributionDonutChart";

interface InsightsData { range: DashboardRange; incidentTrend: IncidentTrendRow[]; statusDistribution: DistributionRow[] }

const STATUS_ORDER = ["Reported", "Under Review", "In Progress", "Resolved", "Rejected"] as const;
// Neutral by design: brand colour is chrome, never data (see the --chart-* block in globals.css).
const trendChartConfig = { reports: { label: "Submitted reports", color: "var(--chart-bar-peak)" } } satisfies ChartConfig;
const statusChartConfig = {
  reported: { label: "Reported", color: "var(--color-lifecycle-reported)" },
  "under-review": { label: "Under Review", color: "var(--color-lifecycle-under-review)" },
  "in-progress": { label: "In Progress", color: "var(--color-lifecycle-in-progress)" },
  resolved: { label: "Resolved", color: "var(--color-lifecycle-resolved)" },
  rejected: { label: "Rejected", color: "var(--color-lifecycle-rejected)" },
} satisfies ChartConfig;

function numeric(value: number | string | null | undefined): number { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function formatShortDate(value: string): string { const date = new Date(value + "T00:00:00"); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
function formatLongDate(value: string): string { const date = new Date(value + "T00:00:00"); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }); }

function IncidentTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload?: { date: string; reports: number } }> }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return <div data-testid="incident-chart-tooltip" className="flex items-center gap-2 rounded-md bg-[var(--chart-bar-peak)] px-2.5 py-1.5 text-xs text-white shadow-lg"><span className="text-white/70">{formatLongDate(row.date)}</span><strong className="font-mono text-sm font-semibold tabular-nums text-white">{numeric(row.reports).toLocaleString()}</strong></div>;
}

function Panel({ title, period, action, children }: { title: string; period: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="@container min-w-0 gap-0 py-0">
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-4 py-2">
        <div className="min-w-0">
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="text-xs text-muted-foreground">{period}</p>
        </div>
        {action}
      </header>
      {children}
    </Card>
  );
}

async function fetchInsights(range: DashboardRange): Promise<InsightsData> {
  const response = await fetch(`/api/admin/dashboard/insights?range=${range}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return (await response.json()) as InsightsData;
}

export function ReportingInsights() {
  const [range, setRange] = useState<DashboardRange>(30);
  const [data, setData] = useState<InsightsData | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const isMobile = useIsMobile();

  const load = useCallback((nextRange: DashboardRange) => {
    fetchInsights(nextRange)
      .then((next) => { setData(next); setError(false); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(30), [load]);

  function changeRange(value: string) {
    const next = Number(value) as DashboardRange;
    if (!DASHBOARD_RANGES.includes(next) || next === range) return;
    setRange(next);
    setLoading(true);
    load(next);
  }

  function retry() { setLoading(true); load(range); }

  const trend = (data?.incidentTrend ?? []).map((row) => ({ date: row.date, reports: numeric(row.report_count) }));
  const reportsInRange = trend.reduce((sum, row) => sum + row.reports, 0);
  // Guarded at 0 so an all-zero range highlights nothing instead of every bar.
  const peakReports = trend.reduce((max, row) => Math.max(max, row.reports), 0);
  const statusCounts = new Map((data?.statusDistribution ?? []).map((row) => [row.label, numeric(row.count)]));
  const statuses = STATUS_ORDER.map((label) => ({ key: label.toLowerCase().replace(/\s+/g, "-"), label, count: statusCounts.get(label) ?? 0 }));
  const firstLoad = loading && !data;

  return (
    <section aria-labelledby="reporting-insights-heading" className="flex min-w-0 flex-col gap-3 print:hidden">
      <h2 className="text-sm font-medium" id="reporting-insights-heading">Reporting Insights</h2>
      {error && !data ? (
        <Card className="flex-row items-center justify-between gap-3 px-4 py-4" role="alert">
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><AlertCircleIcon aria-hidden className="size-4 text-destructive" />Unable to load reporting insights.</p>
          <Button onClick={retry} size="sm" variant="outline"><RotateCwIcon aria-hidden />Retry</Button>
        </Card>
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Panel
            action={
              <Select disabled={loading} onValueChange={changeRange} value={String(range)}>
                <SelectTrigger aria-label="Incident report date range" className="w-36 max-md:min-h-10" size="sm"><SelectValue /></SelectTrigger>
                <SelectContent align="end">{DASHBOARD_RANGES.map((days) => <SelectItem key={days} value={String(days)}>Last {days} days</SelectItem>)}</SelectContent>
              </Select>
            }
            period={firstLoad ? `Last ${range} days` : `${reportsInRange.toLocaleString()} ${reportsInRange === 1 ? "report" : "reports"} in the last ${range} days`}
            title="Incident Reports Over Time"
          >
            <div aria-busy={loading} className="px-4 py-3">
              {firstLoad ? <Skeleton className="h-60 w-full sm:h-64" /> : (
                <>
                  <p className="sr-only" id="incident-chart-description">Submitted citizen reports by calendar date for the last {range} days. Missing dates are shown as zero.</p>
                  <ChartContainer aria-describedby="incident-chart-description" aria-label={`Submitted citizen reports over the last ${range} days`} className="h-60 min-h-60 w-full sm:h-64" config={trendChartConfig} data-testid="incident-trend-chart" role="img">
                    <BarChart accessibilityLayer data={trend} margin={{ left: 8, right: 8, top: 8 }}>
                      <CartesianGrid horizontal stroke="var(--chart-grid)" vertical={false} />
                      <XAxis axisLine={false} dataKey="date" minTickGap={range === 90 ? 42 : 28} tick={{ fill: "var(--chart-axis-text)", fontSize: 11 }} tickCount={isMobile ? 4 : range === 90 ? 6 : 7} tickFormatter={formatShortDate} tickLine={false} tickMargin={8} />
                      <YAxis allowDecimals={false} axisLine={false} orientation="right" tick={{ fill: "var(--chart-axis-text)", fontSize: 11 }} tickLine={false} tickMargin={4} width={40} />
                      <ChartTooltip content={<IncidentTooltip />} cursor={false} wrapperStyle={{ outline: "none" }} />
                      {peakReports > 0 && <ReferenceLine ifOverflow="extendDomain" stroke="var(--chart-reference)" strokeDasharray="4 4" y={peakReports} />}
                      <Bar dataKey="reports" isAnimationActive={false} name="Submitted reports" radius={[4, 4, 0, 0]}>
                        {trend.map((row) => <Cell fill={row.reports === peakReports && peakReports > 0 ? "var(--chart-bar-peak)" : "var(--chart-bar)"} key={row.date} />)}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                  <p className="mt-2 text-xs text-muted-foreground">Daily submitted reports · Missing dates shown as zero{reportsInRange === 0 ? " · No reports in this period" : ""}</p>
                </>
              )}
              <p className={error ? "mt-2 text-sm text-destructive" : "sr-only"} role="status">{error ? "Unable to update the range. Showing the previous range." : loading ? "Updating report range." : ""}</p>
            </div>
          </Panel>
          <Panel period="All tickets, all time" title="Ticket Status Distribution">
            {firstLoad ? <div className="flex items-center justify-center gap-4 px-4 py-6"><Skeleton className="size-36 rounded-full" /><div className="grid w-32 gap-2">{STATUS_ORDER.map((s) => <Skeleton className="h-4" key={s} />)}</div></div> : (
              <DistributionDonutChart ariaLabel="Ticket status distribution" centerLabel="Tickets" config={statusChartConfig} description="All tickets grouped by lifecycle status." items={statuses} />
            )}
          </Panel>
        </div>
      )}
    </section>
  );
}
