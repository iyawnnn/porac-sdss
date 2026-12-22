import type { BarangayCategoryRow } from "@/lib/types/admin-barangay-insights";
import { formatDistributionPercent } from "../dashboard/DistributionChartUtils";
import { EmptyState } from "../shared/EmptyState";

export function CategoryBreakdownList({ categories }: { categories: BarangayCategoryRow[] }) {
  const total = categories.reduce((sum, c) => sum + c.count, 0);

  if (categories.length === 0) {
    return <EmptyState className="items-start p-4 text-left" title="No tickets recorded for this barangay yet." />;
  }

  return (
    <ul className="divide-y divide-border" aria-label="Category breakdown">
      {categories.map((c) => (
        <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-3 gap-y-2 px-4 py-2.5 text-sm" key={c.category}>
          <span className="min-w-0">{c.category}</span>
          <span aria-hidden="true" className="col-span-full row-start-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-[var(--chart-bar-peak)]"
              style={{ width: total > 0 ? `${(c.count / total) * 100}%` : "0%" }}
            />
          </span>
          <span className="w-10 shrink-0 text-end font-mono tabular-nums text-muted-foreground">{c.count}</span>
          <span className="w-12 shrink-0 text-end tabular-nums text-muted-foreground">{formatDistributionPercent(c.count, total)}</span>
        </li>
      ))}
    </ul>
  );
}
