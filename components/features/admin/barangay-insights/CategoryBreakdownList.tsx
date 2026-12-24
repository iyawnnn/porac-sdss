import { ChartBarBigIcon } from "lucide-react";
import type { BarangayCategoryRow } from "@/lib/types/admin-barangay-insights";
import { formatDistributionPercent } from "../dashboard/DistributionChartUtils";
import { EmptyState } from "../shared/EmptyState";

export function CategoryBreakdownList({ categories }: { categories: BarangayCategoryRow[] }) {
  const total = categories.reduce((sum, c) => sum + c.count, 0);

  if (categories.length === 0) {
    return (
      <EmptyState
        className="flex-1 justify-center p-6"
        description="No eligible tickets to summarize. Rejected and merged-away tickets are excluded."
        icon={ChartBarBigIcon}
        title="No category data"
      />
    );
  }

  // Name, count and share sit on one line (names wrap rather than truncate); the bar runs the full
  // row width underneath so every bar starts at the same edge and shares one scale.
  return (
    <ul className="divide-y divide-border" aria-label="Category breakdown">
      {categories.map((c) => (
        <li className="grid grid-cols-[minmax(0,1fr)_2.5rem_3rem] items-start gap-x-3 gap-y-1.5 px-4 py-2.5 text-[13px]" key={c.category}>
          <span className="min-w-0 leading-5 text-pretty">{c.category}</span>
          <span className="text-right leading-5 font-medium tabular-nums">{c.count.toLocaleString()}</span>
          <span className="text-right leading-5 text-muted-foreground tabular-nums">{formatDistributionPercent(c.count, total)}</span>
          <span aria-hidden="true" className="col-span-full h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-[var(--chart-bar-peak)]"
              style={{ width: total > 0 ? `${(c.count / total) * 100}%` : "0%" }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
