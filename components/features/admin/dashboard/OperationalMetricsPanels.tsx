import type { OperationalMetrics, DistributionRow } from "@/lib/types/admin-dashboard";
import { metricDuration } from "@/lib/utils/metric-duration";
import { Card } from "@/components/ui/card";

function Numbers({ rows }: { rows: DistributionRow[] }) {
  return (
    <dl className="grid gap-2">
      {rows.map((row) => (
        <div className="flex items-baseline justify-between gap-3" key={row.label}>
          <dt>{row.label}</dt>
          <dd className="font-mono tabular-nums">{row.count.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}

export function OperationalMetricsPanels({
  metrics,
  medianResolutionHours,
}: {
  metrics: OperationalMetrics;
  medianResolutionHours: number | null;
}) {
  return (
    <section aria-label="Operational ticket metrics" className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card className="gap-0 py-0">
        <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Outcomes</h2>
        <div className="grid divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="space-y-2 p-4">
            <h3 className="font-medium">Pending vs resolved</h3>
            <p className="text-xs text-muted-foreground">Tickets, all time. Pending excludes Rejected.</p>
            <Numbers rows={[
              { label: "Pending", count: metrics.ticketCounts.pending },
              { label: "Resolved", count: metrics.ticketCounts.resolved },
              { label: "Rejected", count: metrics.ticketCounts.rejected },
            ]} />
          </div>
          <div className="space-y-2 p-4">
            <h3 className="font-medium">Resolution outcomes</h3>
            <p className="text-xs text-muted-foreground">Resolved tickets, all time</p>
            <Numbers rows={metrics.resolutionOutcomes} />
          </div>
        </div>
        <dl className="flex items-start justify-between gap-3 border-t border-border px-4 py-3">
          <dt className="font-medium"><span>Median resolution time</span>
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Tickets resolved in the last 30 days with a recorded resolution date.</span>
          </dt>
          <dd className="shrink-0 font-mono tabular-nums">{metricDuration(medianResolutionHours)}</dd>
        </dl>
      </Card>
      <Card className="gap-0 py-0">
        <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Hazard Information (advisory)</h2>
        <div className="space-y-2 p-4">
          <p className="font-medium">Advisory only, not a risk score</p>
          <p className="text-xs text-muted-foreground">Current results for applicable flood and landslide tickets, all time.</p>
          <Numbers rows={metrics.hazardInformation} />
        </div>
      </Card>
    </section>
  );
}
