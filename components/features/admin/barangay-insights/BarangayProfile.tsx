import Link from "next/link";
import type { BarangayProfile as BarangayProfileData } from "@/lib/types/admin-barangay-insights";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "../shared/EmptyState";
import { TABLE_HEAD_CLASS } from "../shared/tableHead";
import { StatusPill } from "../shared/StatusPill";
import { PriorityBadge } from "../work-orders/TicketComboboxSelect";
import { BarangayTrendChart } from "./BarangayTrendChart";
import { CategoryBreakdownList } from "./CategoryBreakdownList";

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatElevation(value: number | null): string {
  return value === null ? "—" : `${Math.round(value)} m`;
}

function KpiTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="space-y-1 bg-card px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
    </div>
  );
}

// Office toggle is plain links (?office=), not client-side state — a full
// page revisit is cheap for a read-only profile and keeps this component
// server-renderable end to end aside from the two chart primitives, which
// are already client components regardless.
function OfficeToggle({ barangayId, office }: { barangayId: number; office: "MEO" | "MDRRMO" | undefined }) {
  const options: { value: "MEO" | "MDRRMO" | undefined; label: string }[] = [
    { value: undefined, label: "All offices" },
    { value: "MEO", label: "MEO" },
    { value: "MDRRMO", label: "MDRRMO" },
  ];
  return (
    <div aria-label="Office" className="flex gap-1 rounded-lg border p-1" role="group">
      {options.map((opt) => (
        <Link
          aria-current={office === opt.value ? "true" : undefined}
          className={`rounded-md px-2.5 py-1 text-xs font-medium ${
            office === opt.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
          }`}
          href={opt.value ? `/admin/barangay-insights/${barangayId}?office=${opt.value}` : `/admin/barangay-insights/${barangayId}`}
          key={opt.label}
        >
          {opt.label}
        </Link>
      ))}
    </div>
  );
}

export function BarangayProfile({
  profile,
  office,
  isSystemAdmin = false,
}: {
  profile: BarangayProfileData;
  office: "MEO" | "MDRRMO" | undefined;
  isSystemAdmin?: boolean;
}) {
  const ticketsHref = `/admin/tickets?barangayId=${profile.barangay_id}`;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">{profile.barangay_name}</h1>
        {isSystemAdmin && <OfficeToggle barangayId={profile.barangay_id} office={office} />}
      </div>

      <Card className="gap-0 py-0">
        <dl className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
          <KpiTile label="Total Tickets" value={profile.kpis.total_tickets} />
          <KpiTile label="Active Tickets" value={profile.kpis.active_tickets} />
          <KpiTile label="Resolved Tickets" value={profile.kpis.resolved_tickets} />
          <KpiTile label="Rejected Tickets" value={profile.kpis.rejected_tickets} />
        </dl>
        <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">Total excludes Rejected and merged-away tickets.</p>
      </Card>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="min-w-0 gap-0 py-0">
          <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-2">
            <h2 className="text-sm font-medium">Incident Trend</h2>
            <p className="text-xs text-muted-foreground">New tickets over the last 30 days</p>
          </header>
          <div className="p-4">
            <BarangayTrendChart data={profile.incidentTrend} />
          </div>
        </Card>

        <Card className="min-w-0 gap-0 py-0">
          <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Category Breakdown</h2>
          <CategoryBreakdownList categories={profile.categoryBreakdown} />
          <p className="mt-auto border-t border-border px-4 py-2.5 text-xs text-muted-foreground">All-time tickets, excluding Rejected and merged-away tickets.</p>
        </Card>
      </div>

      <Card className="min-w-0 gap-0 py-0">
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-1">
          <h2 className="text-sm font-medium">Recent Tickets</h2>
          <Link className="inline-flex min-h-8 items-center rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground max-md:min-h-10" href={ticketsHref}>View all in Ticket Queue</Link>
        </header>
          {profile.recentTickets.length === 0 ? (
            <EmptyState className="items-start p-4 text-left" title="No tickets recorded for this barangay yet." />
          ) : (
            <Table aria-label="Most recent ten tickets" className="min-w-[44rem] text-[13px]">
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className={TABLE_HEAD_CLASS + " pl-4"} scope="col">Ticket</TableHead>
                  <TableHead className={TABLE_HEAD_CLASS} scope="col">Category</TableHead>
                  <TableHead className={TABLE_HEAD_CLASS + " text-center"} scope="col">Op. Priority</TableHead>
                  <TableHead className={TABLE_HEAD_CLASS + " text-center"} scope="col">Status</TableHead>
                  <TableHead className={TABLE_HEAD_CLASS + " pr-4 text-end"} scope="col">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {profile.recentTickets.map((t) => {
                  return (
                    <TableRow className="hover:bg-muted/40" key={t.id}>
                      <TableCell className="max-w-72 py-2.5 pl-4 whitespace-normal wrap-anywhere">
                        <Link className="flex min-h-6 items-center font-medium hover:underline" href={`/admin/tickets/${t.id}`}>
                          {t.title ?? `Ticket #${t.id}`}
                        </Link>
                        <div className="text-xs text-muted-foreground">Ticket <span className="font-mono">#{t.id}</span></div>
                      </TableCell>
                      <TableCell className="max-w-52 whitespace-normal">{t.category}</TableCell>
                      <TableCell className="text-center">
                        <PriorityBadge priorityIndex={t.priority_index} />
                      </TableCell>
                      <TableCell className="text-center"><StatusPill status={t.status} /></TableCell>
                      <TableCell className="pr-4 text-end text-xs text-muted-foreground">{formatDate(t.created_at)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
      </Card>

      <Card className="gap-0 py-0">
        <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Terrain (informational)</h2>
        <dl className="grid grid-cols-3 divide-x divide-border">
          <div className="px-4 py-3"><dt className="text-xs text-muted-foreground">Minimum</dt><dd className="mt-1 font-mono text-lg font-medium tabular-nums">{formatElevation(profile.elevation.elevation_min)}</dd></div>
          <div className="px-4 py-3"><dt className="text-xs text-muted-foreground">Average</dt><dd className="mt-1 font-mono text-lg font-medium tabular-nums">{formatElevation(profile.elevation.elevation_avg)}</dd></div>
          <div className="px-4 py-3"><dt className="text-xs text-muted-foreground">Maximum</dt><dd className="mt-1 font-mono text-lg font-medium tabular-nums">{formatElevation(profile.elevation.elevation_max)}</dd></div>
        </dl>
        <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">Elevation from the digital elevation model.</p>
      </Card>
    </div>
  );
}
