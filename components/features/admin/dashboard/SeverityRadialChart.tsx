"use client";

import { RadialBar, RadialBarChart } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { DISTRIBUTION_CHART_SIZE, DistributionLayout, DistributionLegend, distributionDescription, formatDistributionPercent, normalizeDistribution, type DistributionChartItem } from "./DistributionChartUtils";


export function SeverityRadialChart({ ariaLabel, description, items, config }: { ariaLabel: string; description: string; items: DistributionChartItem[]; config: ChartConfig }) {
  const rows = normalizeDistribution(items, config); const total = rows.reduce((sum, item) => sum + item.count, 0); const hasData = total > 0;
  const chartData = hasData ? rows : [{ key: "empty", label: "No reports", count: 1, fill: "var(--muted)" }];
  const descriptionId = "radial-description-" + ariaLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  // innerRadius leaves room for the centre total; four rings over the outer 54% match the donut's
  // ring band (64–96%) closely enough to read at the same weight.
  return <DistributionLayout
    chart={<div className="relative shrink-0"><ChartContainer aria-describedby={descriptionId} aria-label={ariaLabel} className={DISTRIBUTION_CHART_SIZE} config={config} role="img"><RadialBarChart accessibilityLayer barCategoryGap="18%" data={chartData} endAngle={-270} innerRadius="46%" outerRadius="100%" startAngle={90}><ChartTooltip content={hasData ? <ChartTooltipContent hideLabel nameKey="label" formatter={(_value, _name, item) => { const row = item.payload as (typeof rows)[number]; return <div className="flex w-full items-center justify-between gap-4"><span className="text-muted-foreground">{row.label}</span><span className="font-mono font-medium tabular-nums text-foreground">{row.count.toLocaleString()} ({formatDistributionPercent(row.count, total)})</span></div>; }} /> : undefined} cursor={false} /><RadialBar background={{ fill: "var(--muted)" }} cornerRadius={4} dataKey="count" isAnimationActive={false} /></RadialBarChart></ChartContainer>
      {/* HTML overlay: this Recharts version gives a radial chart's Label no centre coordinates. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="font-mono text-2xl font-semibold tabular-nums text-foreground">{total.toLocaleString()}</span><span className="text-[11px] text-muted-foreground">Reports</span></span>
    </div>}
    data-chart-kind="radial-bar"
    data-testid="severity-radial-chart"
    legend={<><p className="sr-only" id={descriptionId}>{distributionDescription(description, rows, total)}</p><DistributionLegend ariaLabel={ariaLabel} items={rows} total={total} /></>}
  />;
}
