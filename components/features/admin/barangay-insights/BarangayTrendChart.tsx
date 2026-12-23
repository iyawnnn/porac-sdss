"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { BarangayTrendRow } from "@/lib/types/admin-barangay-insights";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";

const trendChartConfig = { tickets: { label: "New tickets", color: "var(--chart-bar-peak)" } } satisfies ChartConfig;

function formatShortDate(value: string): string {
  const date = new Date(value + "T00:00:00");
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatLongDate(value: string): string {
  const date = new Date(value + "T00:00:00");
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { weekday: "short", month: "long", day: "numeric", year: "numeric" });
}

function TrendTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload?: { date: string; tickets: number } }> }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="grid min-w-44 gap-1 rounded-lg border bg-background px-3 py-2 text-xs shadow-xl">
      <p className="font-medium">{formatLongDate(row.date)}</p>
      <div className="flex items-center justify-between gap-4 text-muted-foreground">
        <span>New tickets</span>
        <strong className="text-sm text-foreground tabular-nums">{row.tickets.toLocaleString()}</strong>
      </div>
    </div>
  );
}

// 30-day fixed window, no range toggle — this is a barangay-level profile,
// not a second dashboard; DashboardClient already owns the 7/30/90 control
// for city/office-wide trends. One bar per day: the counts are daily totals,
// so a smoothed line would suggest activity between them that never happened.
export function BarangayTrendChart({ data }: { data: BarangayTrendRow[] }) {
  const trend = data.map((row) => ({ date: row.date, tickets: row.ticket_count }));
  return (
    <ChartContainer
      aria-label="New tickets per day over the last 30 days"
      className="aspect-auto h-full min-h-56 w-full"
      config={trendChartConfig}
      role="img"
    >
      <BarChart accessibilityLayer barCategoryGap="22%" data={trend} margin={{ top: 4, left: 0, right: 4, bottom: 0 }}>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <YAxis allowDecimals={false} axisLine={false} tickLine={false} tickMargin={4} width={28} />
        <XAxis axisLine={{ stroke: "var(--chart-grid)" }} dataKey="date" minTickGap={24} tickFormatter={formatShortDate} tickLine={false} tickMargin={8} />
        <ChartTooltip content={<TrendTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} wrapperStyle={{ outline: "none" }} />
        <Bar dataKey="tickets" fill="var(--color-tickets)" isAnimationActive={false} maxBarSize={18} name="New tickets" radius={[2, 2, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
}
