import type { OperationalMetrics, DistributionRow } from "@/lib/types/admin-dashboard";
import { metricDuration } from "@/lib/utils/metric-duration";
import { Card } from "@/components/ui/card";

function Numbers({ rows }: { rows: DistributionRow[] }) {
  return (
    <dl className="grid gap-2 text-sm">
      {rows.map((row) => (
        <div className="flex items-baseline justify-between gap-3" key={row.label}>
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="font-mono tabular-nums">{row.count.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}

function Block({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3 p-4">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-xs text-muted-foreground">{note}</p>
      </div>
      {children}
    </div>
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
        <div className="grid flex-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <Block note="All time · Pending excludes Rejected" title="Pending vs resolved">
            <Numbers rows={[
              { label: "Pending", count: metrics.ticketCounts.pending },
              { label: "Resolved", count: metrics.ticketCounts.resolved },
              { label: "Rejected", count: metrics.ticketCounts.rejected },
            ]} />
          </Block>
          <Block note="Resolved tickets, all time" title="Resolution outcomes">
            <Numbers rows={metrics.resolutionOutcomes} />
          </Block>
        </div>
        <dl className="flex items-baseline justify-between gap-3 border-t border-border px-4 py-3 text-sm">
          <dt><span className="font-medium">Median resolution time</span>
            <span className="ml-2 text-xs text-muted-foreground">resolved in the last 30 days</span>
          </dt>
          <dd className="shrink-0 font-mono tabular-nums">{metricDuration(medianResolutionHours)}</dd>
        </dl>
      </Card>
      <Card className="gap-0 py-0">
        <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Hazard Information (advisory)</h2>
        <Block note="Applicable flood and landslide tickets, all time" title="Advisory only, not a risk score">
          <Numbers rows={metrics.hazardInformation} />
        </Block>
      </Card>
    </section>
  );
}
