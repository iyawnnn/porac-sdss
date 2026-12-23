import Link from "next/link";
import { ActivityIcon, ArrowRightIcon, ChevronRightIcon, InfoIcon, MountainIcon, TicketIcon } from "lucide-react";
import type { BarangayProfile as BarangayProfileData } from "@/lib/types/admin-barangay-insights";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hint } from "@/components/ui/tooltip";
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

function formatElevation(value: number | null) {
  // A missing reading is never shown as 0 m.
  return value === null
    ? <span className="text-muted-foreground/60" title="Not available"><span aria-hidden="true">—</span><span className="sr-only">Not available</span></span>
    : `${Math.round(value)} m`;
}

const TOTAL_NOTE = "Total excludes Rejected and merged-away tickets.";
const BREAKDOWN_NOTE = "All-time tickets in each category, excluding Rejected and merged-away tickets.";
const TERRAIN_NOTE = "Elevation from the digital elevation model. Shown for context only; it is not a hazard or risk rating.";

// Same panel as the approved Work Orders / Flagged KPIs: one bordered strip with hairline dividers.
const KPI_ITEM = "flex flex-col justify-between gap-1 border-border px-4 py-3 odd:border-r nth-[n+3]:max-sm:border-t sm:not-last:border-r";

// A tooltip for sighted pointer/keyboard users; the hidden note keeps the definition in the
// accessible description even while the tooltip is closed (Radix only describes it when open).
function DefinitionHint({ id, note, children }: { id: string; note: string; children: React.ReactElement }) {
  return (
    <>
      <Hint label={note}>{children}</Hint>
      <span hidden id={id}>{note}</span>
    </>
  );
}

function KpiTile({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className={KPI_ITEM}>
      <dt className="text-xs font-medium text-muted-foreground">
        {note ? (
          <DefinitionHint id="kpi-total-note" note={note}>
            <button aria-describedby="kpi-total-note" className="cursor-help rounded-sm underline decoration-muted-foreground/50 decoration-dotted underline-offset-4" type="button">
              {label}
            </button>
          </DefinitionHint>
        ) : (
          label
        )}
      </dt>
      <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
    </div>
  );
}

function InfoHint({ id, label, note }: { id: string; label: string; note: string }) {
  return (
    <DefinitionHint id={id} note={note}>
      <button aria-describedby={id} aria-label={label} className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground" type="button">
        <InfoIcon aria-hidden="true" className="size-3.5" />
      </button>
    </DefinitionHint>
  );
}

function PanelHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-1.5">
      <h2 className="text-sm font-medium">{title}</h2>
      {children && <div className="flex items-center gap-1 text-xs text-muted-foreground">{children}</div>}
    </header>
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
  const hasTrend = profile.incidentTrend.some((row) => row.ticket_count > 0);
  const { elevation_min, elevation_avg, elevation_max } = profile.elevation;
  const hasElevation = elevation_min !== null || elevation_avg !== null || elevation_max !== null;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">{profile.barangay_name}</h1>
        {isSystemAdmin && <OfficeToggle barangayId={profile.barangay_id} office={office} />}
      </div>

      <dl className="grid grid-cols-2 rounded-xl border border-border bg-card sm:grid-cols-4">
        <KpiTile label="Total Tickets" note={TOTAL_NOTE} value={profile.kpis.total_tickets} />
        <KpiTile label="Active Tickets" value={profile.kpis.active_tickets} />
        <KpiTile label="Resolved Tickets" value={profile.kpis.resolved_tickets} />
        <KpiTile label="Rejected Tickets" value={profile.kpis.rejected_tickets} />
      </dl>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* The chart grows to the row's height, so a long category list never leaves a gap under it. */}
        <Card className="min-w-0 gap-0 py-0">
          <PanelHeader title="Incident Trend">
            <span>New tickets per day · Last 30 days</span>
          </PanelHeader>
          {hasTrend ? (
            <div className="flex-1 px-3 pt-3 pb-2">
              <BarangayTrendChart data={profile.incidentTrend} />
            </div>
          ) : (
            <EmptyState className="min-h-40 flex-1 justify-center p-6 lg:min-h-56" description="No new tickets in the last 30 days." icon={ActivityIcon} title="No recent activity" />
          )}
        </Card>

        <Card className="min-w-0 gap-0 py-0">
          <PanelHeader title="Category Breakdown">
            <span>All-time</span>
            <InfoHint id="category-breakdown-note" label="About the category breakdown" note={BREAKDOWN_NOTE} />
          </PanelHeader>
          <CategoryBreakdownList categories={profile.categoryBreakdown} />
        </Card>
      </div>

      <Card className="min-w-0 gap-0 py-0">
        <PanelHeader title="Recent Tickets">
          {profile.recentTickets.length > 0 && <Button asChild className="-mr-2 h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground max-md:h-9" size="sm" variant="ghost">
            <Link href={ticketsHref}>
              View all in Ticket Queue
              <ArrowRightIcon aria-hidden="true" className="size-3.5" />
            </Link>
          </Button>}
        </PanelHeader>
        {profile.recentTickets.length === 0 ? (
          <EmptyState className="p-8" description="Tickets reported in this barangay will appear here." icon={TicketIcon} title="No tickets yet" />
        ) : (
          <Table aria-label="Most recent ten tickets" className="min-w-[46rem] table-fixed text-[13px] [&_td]:py-2 [&_th]:h-9">
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className={TABLE_HEAD_CLASS + " w-[38%] pl-4"} scope="col">Ticket</TableHead>
                <TableHead className={TABLE_HEAD_CLASS} scope="col">Category</TableHead>
                <TableHead className={TABLE_HEAD_CLASS + " w-28 text-center"} scope="col">Op. Priority</TableHead>
                <TableHead className={TABLE_HEAD_CLASS + " w-28 text-center"} scope="col">Status</TableHead>
                <TableHead className={TABLE_HEAD_CLASS + " w-28 text-right"} scope="col">Created</TableHead>
                <TableHead className="w-10 pr-4" scope="col"><span className="sr-only">Open</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profile.recentTickets.map((t) => {
                const title = t.title ?? `Ticket #${t.id}`;
                return (
                  // As on the Barangay Insights index: the title link covers the row, and keyboard
                  // focus outlines the whole row.
                  <TableRow
                    className="group relative h-11 hover:bg-muted/50 has-[a:focus-visible]:bg-muted/50 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring"
                    key={t.id}
                  >
                    <TableCell className="pl-4">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">#{t.id}</span>
                        <Link className="truncate font-medium outline-none! after:absolute after:inset-0 group-hover:text-primary" href={`/admin/tickets/${t.id}`} title={title}>
                          {title}
                        </Link>
                      </div>
                    </TableCell>
                    <TableCell className="truncate" title={t.category}>{t.category}</TableCell>
                    <TableCell className="text-center"><PriorityBadge priorityIndex={t.priority_index} /></TableCell>
                    <TableCell className="text-center"><StatusPill status={t.status} /></TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground tabular-nums">{formatDate(t.created_at)}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <ChevronRightIcon aria-hidden="true" className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none" />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <section aria-labelledby="terrain-heading" className="rounded-xl border border-border bg-card">
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-1.5">
          <h2 className="text-sm font-medium" id="terrain-heading">Terrain (informational)</h2>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <span>Elevation</span>
            <InfoHint id="terrain-note" label="About the terrain figures" note={TERRAIN_NOTE} />
          </div>
        </header>
        {hasElevation ? <dl className="grid grid-cols-3 divide-x divide-border">
          {([
            ["Minimum", profile.elevation.elevation_min],
            ["Average", profile.elevation.elevation_avg],
            ["Maximum", profile.elevation.elevation_max],
          ] as const).map(([label, value]) => (
            <div className="flex flex-col gap-1 px-4 py-3" key={label}>
              <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="text-lg font-medium tabular-nums">{formatElevation(value)}</dd>
            </div>
          ))}
        </dl> : (
          <EmptyState className="p-6" description="No elevation data is available for this barangay." icon={MountainIcon} title="Elevation unavailable" />
        )}
      </section>
    </div>
  );
}
