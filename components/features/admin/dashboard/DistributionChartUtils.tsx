import type { ChartConfig } from "@/components/ui/chart";

export type DistributionChartItem = {
  key: string;
  label: string;
  count: number | string | null | undefined;
};

export type NormalizedDistributionItem = {
  key: string;
  label: string;
  count: number;
  fill: string;
};

export function safeChartNumber(value: number | string | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatDistributionPercent(count: number, total: number): string {
  if (total <= 0) return "0%";
  const percent = Math.round((count / total) * 1000) / 10;
  return Number.isInteger(percent) ? percent.toFixed(0) + "%" : percent.toFixed(1) + "%";
}

export function normalizeDistribution(items: DistributionChartItem[], config?: ChartConfig): NormalizedDistributionItem[] {
  return items.map((item) => ({ ...item, count: safeChartNumber(item.count), fill: config?.[item.key]?.color ?? "var(--color-" + item.key + ")" }));
}

// Shared by the category donut and the severity radial so both read at the same weight. Sizes and
// the side-by-side switch follow the card's own width (@container on the card), so they respond to
// the sidebar as well as the viewport; narrow cards stack the legend under the chart.
export const DISTRIBUTION_CHART_SIZE = "size-44 min-h-44 shrink-0 @lg:size-40 @lg:min-h-40 @xl:size-44 @xl:min-h-44 @2xl:size-52 @2xl:min-h-52";

export function DistributionLayout({ chart, legend, className, ...rest }: { chart: React.ReactNode; legend: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={"flex min-h-0 flex-1 flex-col justify-center px-5 py-5 " + (className ?? "")} {...rest}>
    <div className="mx-auto flex w-full min-w-0 max-w-sm flex-col items-center gap-5 @lg:max-w-none @lg:flex-row @lg:justify-center @lg:gap-6 @2xl:gap-10">
      {chart}
      <div className="w-full min-w-0 @lg:max-w-sm @lg:flex-1">{legend}</div>
    </div>
  </div>;
}

// One grid for every row (subgrid) so swatches, labels, counts and percentages share columns.
export function DistributionLegend({ ariaLabel, items, total }: { ariaLabel: string; items: NormalizedDistributionItem[]; total: number }) {
  return <ul aria-label={ariaLabel + " legend"} className="grid w-full min-w-0 grid-cols-[0.625rem_minmax(0,1fr)_auto_2.75rem] gap-x-2.5 gap-y-2 text-[13px] leading-snug">
    {items.map((item) => <li className="col-span-4 grid grid-cols-subgrid items-baseline" key={item.key}>
      <span aria-hidden="true" className="size-2.5 translate-y-px rounded-full" data-testid={"legend-swatch-" + item.key} style={{ backgroundColor: item.fill }} />
      <span className="min-w-0 wrap-break-word">{item.label}</span>
      <span className="text-end font-mono tabular-nums">{item.count.toLocaleString()}</span>
      <span className="text-end tabular-nums text-muted-foreground">{formatDistributionPercent(item.count, total)}</span>
    </li>)}
  </ul>;
}

export function distributionDescription(description: string, items: NormalizedDistributionItem[], total: number) {
  return description + " Total: " + total.toLocaleString() + ". " + items.map((item) => item.label + ": " + item.count.toLocaleString() + ", " + formatDistributionPercent(item.count, total)).join(". ") + ".";
}

