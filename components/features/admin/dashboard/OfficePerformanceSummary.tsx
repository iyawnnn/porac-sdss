import type { OfficePerformanceSummary as OfficePerformanceSummaryData } from "@/lib/types/admin-dashboard";
import { Card } from "@/components/ui/card";

export function OfficePerformanceSummary({ summary }: { summary: OfficePerformanceSummaryData }) {
  return (
    <Card aria-label="Office performance summary" className="gap-0 py-0" role="region">
      <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Office Performance Summary</h2>
      <dl className="grid flex-1 grid-cols-2 divide-x divide-border">
        <div className="space-y-1 px-4 py-3">
          <dt className="text-sm text-muted-foreground">In Progress Work Orders</dt>
          <dd className="text-2xl font-semibold tabular-nums">{summary.inProgressWorkOrders.toLocaleString()}</dd>
        </div>
        <div className="space-y-1 px-4 py-3">
          <dt className="text-sm text-muted-foreground">Completed This Week</dt>
          <dd className="text-2xl font-semibold tabular-nums">{summary.completedWorkOrdersThisWeek.toLocaleString()}</dd>
        </div>
      </dl>
    </Card>
  );
}
