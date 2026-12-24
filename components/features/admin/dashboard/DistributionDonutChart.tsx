"use client";

import { Pie, PieChart } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { DISTRIBUTION_CHART_SIZE, DistributionLayout, DistributionLegend, distributionDescription, formatDistributionPercent, normalizeDistribution, type DistributionChartItem } from "./DistributionChartUtils";

export type DistributionDonutItem = DistributionChartItem;
export { formatDistributionPercent } from "./DistributionChartUtils";

export function DistributionDonutChart({ ariaLabel, description, items, config, centerLabel = "Total", className, size = "default" }: { ariaLabel: string; description: string; items: DistributionDonutItem[]; config: ChartConfig; centerLabel?: string; className?: string; size?: "compact" | "default" | "large" }) {
  const rows = normalizeDistribution(items, config);
  const total = rows.reduce((sum, item) => sum + item.count, 0);
  const chartData = rows.filter((item) => item.count > 0);
  const hasData = chartData.length > 0;
  const pieData = hasData ? chartData : [{ key: "empty", label: "No data", count: 1, fill: "var(--muted)" }];
  const descriptionId = "donut-description-" + ariaLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  const chartSize = size === "compact" ? "size-32 min-h-32 shrink-0 @sm:size-36 @sm:min-h-36" : size === "large" ? "size-56 min-h-56 shrink-0 @sm:size-60 @sm:min-h-60" : DISTRIBUTION_CHART_SIZE;
  return <DistributionLayout
    chart={<div className="relative shrink-0"><ChartContainer aria-describedby={descriptionId} aria-label={ariaLabel} className={chartSize} config={config} role="img">
      <PieChart accessibilityLayer><ChartTooltip content={hasData ? <ChartTooltipContent hideLabel nameKey="label" formatter={(value, _name, item) => { const row = item.payload as (typeof rows)[number]; return <div className="flex w-full items-center justify-between gap-4"><span className="text-muted-foreground">{row.label}</span><span className="font-mono font-medium tabular-nums text-foreground">{row.count.toLocaleString()} ({formatDistributionPercent(row.count, total)})</span></div>; }} /> : undefined} cursor={false} /><Pie data={pieData} dataKey="count" innerRadius="64%" nameKey="label" outerRadius="96%" paddingAngle={hasData ? 2 : 0} isAnimationActive={false} stroke="var(--card)"></Pie></PieChart>
    </ChartContainer>
      {/* HTML overlay: this Recharts version passes a pie Label no centre coordinates. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="font-mono text-2xl font-semibold tabular-nums text-foreground">{total.toLocaleString()}</span><span className="text-[11px] text-muted-foreground">{centerLabel}</span></span>
    </div>}
    className={className}
    data-chart-kind="donut"
    data-testid="distribution-donut"
    legend={<><p className="sr-only" id={descriptionId}>{distributionDescription(description, rows, total)}</p><span className="sr-only" data-testid="donut-center-summary">{total.toLocaleString()} {centerLabel}</span><DistributionLegend ariaLabel={ariaLabel} items={rows} total={total} /></>}
  />;
}
