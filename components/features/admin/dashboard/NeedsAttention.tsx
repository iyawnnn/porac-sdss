import Link from "next/link";
import { AlertTriangle, CalendarClock, ChevronRight, ClipboardCheck, ShieldAlert, type LucideIcon } from "lucide-react";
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
  const body = (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon aria-hidden="true" className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm", nonzero ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
      <span className={cn("w-12 shrink-0 text-end font-mono text-sm tabular-nums", nonzero ? cn("font-semibold", tone) : "text-muted-foreground")}>{count.toLocaleString()}</span>
      {/* Reserve the chevron's width on every row so counts stay in one column. */}
      <ChevronRight aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", href ? "group-hover:translate-x-0.5 group-hover:text-foreground" : "invisible")} />
    </>
  );
  // flex-1 spreads the rows over the panel when the grid row is taller than they are.
  const rowClass = "flex min-h-14 flex-1 items-center gap-3 border-b border-border px-4 py-2.5";
  if (!href) return <div className={rowClass}>{body}</div>;
  return (
    <Link className={cn(rowClass, "group outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset")} href={href}>
      {body}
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
    <Card aria-label="Needs attention" className="min-w-0 gap-0 py-0" role="region">
      <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Needs Attention</h2>
      <div className="flex flex-1 flex-col">
        {/* The three work rows keep their own container (e2e counts them); `contents` lets all
            four rows share the column's height evenly. */}
        <div className="contents" data-testid="needs-attention-rows">
          {/* /admin/work-orders?overdue=true — real, existing WorkOrdersWorkspace filter. */}
          <AttentionRow
            count={overdueWorkOrders}
            description="Past their due date"
            href="/admin/work-orders?overdue=true"
            icon={AlertTriangle}
            label="Overdue Work"
            tone="text-destructive"
          />
          {/* No due-date-specific filter exists on Work Orders (only the
              boolean ?overdue=true above) — not linked rather than inventing one. */}
          <AttentionRow
            count={data.dueTodayWorkOrders.length}
            description="Work orders, up to 5"
            icon={CalendarClock}
            label="Due Today"
            tone="text-warning"
          />
          <AttentionRow
            count={flaggedReportsPending}
            description="Awaiting moderation review"
            href="/admin/flagged"
            icon={ShieldAlert}
            label="Flagged Reports Pending"
            tone="text-flag"
          />
        </div>
        {/* The Ticket Queue has no acknowledgment filter, so this row is not linked. */}
        <AttentionRow
          count={acknowledgments.awaiting}
          description="Active tickets"
          icon={ClipboardCheck}
          label="Awaiting acknowledgment"
          tone="text-foreground"
        />
      </div>
      <dl aria-label="Acknowledgments" className="grid gap-1 bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
        <div className="flex items-baseline justify-between gap-3">
          <dt>Acknowledged active tickets</dt>
          <dd className="shrink-0 font-mono tabular-nums text-foreground">{acknowledgments.acknowledged.toLocaleString()}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt>Median time to acknowledge (last 30 days)</dt>
          <dd className="shrink-0 text-end tabular-nums text-foreground">{metricDuration(acknowledgments.medianHours30d)}</dd>
        </div>
      </dl>
    </Card>
  );
}
