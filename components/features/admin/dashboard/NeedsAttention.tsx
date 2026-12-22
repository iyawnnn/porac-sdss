import Link from "next/link";
import { AlertTriangle, CalendarClock, ClipboardCheck, ShieldAlert, type LucideIcon } from "lucide-react";
import type { OperationalMetrics, NeedsAttention as NeedsAttentionData } from "@/lib/types/admin-dashboard";
import { Card } from "@/components/ui/card";
import { metricDuration } from "@/lib/utils/metric-duration";
import { cn } from "@/lib/utils";

// Compact awareness feed, not a work queue — one aggregate row per
// condition (icon, label, count, short description), never a per-item list.
// The detailed actionable queue lives in DashboardClient's "Highest Priority
// Actions" table; this rail must not duplicate the same tickets one-by-one.
function AttentionRow({ icon: Icon, tone, label, count, description, href }: { icon: LucideIcon; tone: string; label: string; count: number; description: string; href?: string }) {
  const nonzero = count > 0;
  const row = (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon aria-hidden="true" className="size-4" /></span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", nonzero ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <span className={cn("shrink-0 font-mono text-sm tabular-nums", nonzero ? cn("font-semibold", tone) : "text-muted-foreground")}>{count.toLocaleString()}</span>
    </div>
  );
  if (!href) return row;
  return (
    <Link className="block hover:bg-muted/40" href={href}>
      {row}
    </Link>
  );
}

export function NeedsAttention({ acknowledgments, data, flaggedReportsPending, overdueWorkOrders }: {
  acknowledgments: OperationalMetrics["acknowledgments"];
  data: NeedsAttentionData;
  flaggedReportsPending: number;
  overdueWorkOrders: number;
}) {
  return (
    <Card aria-label="Needs attention" className="gap-0 py-0" role="region">
      <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Needs Attention</h2>
      <div className="divide-y divide-border" data-testid="needs-attention-rows">
          {/* /admin/work-orders?overdue=true — real, existing WorkOrdersWorkspace filter. */}
          <AttentionRow
            count={overdueWorkOrders}
            description="Work orders past their due date"
            href="/admin/work-orders?overdue=true"
            icon={AlertTriangle}
            label="Overdue Work"
            tone="text-destructive"
          />
          {/* No due-date-specific filter exists on Work Orders (only the
              boolean ?overdue=true above) — not linked rather than inventing one. */}
          <AttentionRow
            count={data.dueTodayWorkOrders.length}
            description="Work orders due today (up to 5)"
            icon={CalendarClock}
            label="Due Today"
            tone="text-warning"
          />
          <AttentionRow
            count={flaggedReportsPending}
            description="Reports awaiting moderation review"
            href="/admin/flagged"
            icon={ShieldAlert}
            label="Flagged Reports Pending"
            tone="text-flag"
          />
      </div>
      <div className="border-t border-border">
        <AttentionRow
          count={acknowledgments.awaiting}
          description="Active tickets"
          icon={ClipboardCheck}
          label="Awaiting acknowledgment"
          tone="text-foreground"
        />
        <dl aria-label="Acknowledgments" className="grid gap-1 border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <div className="flex justify-between gap-3">
            <dt>Acknowledged active tickets</dt>
            <dd className="tabular-nums text-foreground">{acknowledgments.acknowledged.toLocaleString()}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Median time to acknowledge <span className="block">(acknowledged in the last 30 days)</span></dt>
            <dd className="text-end tabular-nums text-foreground">{metricDuration(acknowledgments.medianHours30d)}</dd>
          </div>
        </dl>
      </div>
    </Card>
  );
}
