"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { SearchIcon, SearchXIcon, ShieldAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import { TABLE_HEAD_CLASS } from "@/components/features/admin/shared/tableHead";
import { FlagsCell } from "@/components/features/admin/flagged/queue/FlaggedRow";
import type { FocalIntakeRow, IntakeState } from "@/lib/types/admin-focal-intake";

const INTAKE_STATES: IntakeState[] = ["New", "Acknowledged", "Screened", "Forwarded", "Escalated"];
const PAGE_SIZE = 25;
type StateFilter = "All" | IntakeState;
type OfficeFilter = "All" | "MEO" | "MDRRMO";
// The Hazard Urgency filter was removed in manuscript revision Phase 1, step
// 6b, with no replacement: Operational Priority has no manuscript-defined
// levels to filter by.

function matchesSearch(report: FocalIntakeRow, query: string): boolean {
  if (!query) return true;
  return (
    report.reportReference.toLowerCase().includes(query) ||
    report.category.toLowerCase().includes(query) ||
    report.barangayName.toLowerCase().includes(query)
  );
}

function formatSubmittedAgo(at: string): string {
  const hours = (Date.now() - new Date(at).getTime()) / (1000 * 60 * 60);
  if (hours < 1) return "under an hour ago";
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// Municipality-wide incoming-report monitoring/screening table — a
// separate surface from the operational Ticket Queue, not an all-office
// adaptation of it. Filtering is client-side over the already-fetched
// intake rows (the API itself has no office/status query params to widen —
// see FocalIntakeService.listIntake).
// Batch 4's Flagged Reports surface (§15) is deliberately not a separate
// page/API — it's this exact table with `flaggedOnly` pre-set from the
// nav link's `?flagged=true`, using the `flags` this component already
// received on every row. Focal gets a read-only view of the same integrity
// signals ReportsService.submit() writes for operational moderation
// (FlagBadge is shared, not duplicated) — never quarantine/moderation
// controls, which stay behind ModerationController's OperationalStaffGuard.
export function FocalIntakeQueue({
  initialRows,
  initialFlaggedOnly = false,
}: {
  initialRows: FocalIntakeRow[];
  initialFlaggedOnly?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<StateFilter>("All");
  const [officeFilter, setOfficeFilter] = useState<OfficeFilter>("All");
  const [flaggedOnly, setFlaggedOnly] = useState(initialFlaggedOnly);
  const [page, setPage] = useState(1);

  const reports = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...initialRows]
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
      .filter((report) => {
        if (flaggedOnly && report.flags.length === 0) return false;
        if (stateFilter !== "All" && report.intakeState !== stateFilter) return false;
        if (officeFilter !== "All" && report.routedOffice !== officeFilter) return false;
        return matchesSearch(report, query);
      });
  }, [initialRows, search, stateFilter, officeFilter, flaggedOnly]);

  const lastPage = Math.max(1, Math.ceil(reports.length / PAGE_SIZE));
  const currentPage = Math.min(page, lastPage);
  const offset = (currentPage - 1) * PAGE_SIZE;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{flaggedOnly ? "Flagged Reports" : "Intake Queue"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {flaggedOnly
            ? "Incoming reports with integrity flags raised at intake."
            : "Incoming reports across MEO and MDRRMO."}
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <div className="relative w-full max-w-[340px] min-w-[200px] flex-1">
            <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search intake queue"
              className="h-10 bg-card pl-8 text-[13px] md:h-8"
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Report reference, category or barangay"
              type="search"
              value={search}
            />
          </div>

          <Button
            aria-pressed={flaggedOnly}
            className="h-10 text-[13px] md:h-8"
            onClick={() => { setFlaggedOnly((v) => !v); setPage(1); }}
            size="sm"
            variant={flaggedOnly ? "default" : "outline"}
          >
            <ShieldAlertIcon aria-hidden="true" className="size-3.5" />
            Flagged only
          </Button>

          <Select onValueChange={(v) => { setStateFilter(v as StateFilter); setPage(1); }} value={stateFilter}>
            <SelectTrigger aria-label="Filter by intake state" className="w-[168px] bg-card text-[13px] data-[size=sm]:h-10 md:data-[size=sm]:h-8" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All intake states</SelectItem>
              {INTAKE_STATES.map((state) => <SelectItem key={state} value={state}>{state}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select onValueChange={(v) => { setOfficeFilter(v as OfficeFilter); setPage(1); }} value={officeFilter}>
            <SelectTrigger aria-label="Filter by routed office" className="w-36 bg-card text-[13px] data-[size=sm]:h-10 md:data-[size=sm]:h-8" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Offices</SelectItem>
              <SelectItem value="MEO">MEO</SelectItem>
              <SelectItem value="MDRRMO">MDRRMO</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Table className="min-w-[1080px] text-[13px]">
          <TableCaption className="sr-only">Incoming reports, filtered by intake state and routed office.</TableCaption>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className={TABLE_HEAD_CLASS + " pl-4"} scope="col">Report</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Acknowledgment</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Location</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Category</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Routed To</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Op. Priority</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Intake State</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Submitted</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " pr-4 text-end"} scope="col">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reports.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell className="p-0" colSpan={9}>
                  <EmptyState description="Try widening your search or clearing filters." icon={SearchXIcon} title="No reports match this filter." />
                </TableCell>
              </TableRow>
            ) : (
              reports.slice(offset, offset + PAGE_SIZE).map((report) => {
                return (
                  <TableRow className="h-12 hover:bg-muted/40" key={report.reportId}>
                    <TableCell className="max-w-56 py-1 pl-4">
                      <Link className="inline-flex min-h-6 items-center font-medium tabular-nums hover:underline" href={`/admin/focal/intake/${report.reportId}`}>
                        {report.reportReference}
                      </Link>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">{report.ticketReference}</span>
                        {report.flags.length > 0 && <FlagsCell flags={report.flags} />}
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <Badge className={report.acknowledgedAt ? undefined : "bg-info-tint text-info-ink"} variant={report.acknowledgedAt ? "outline" : "secondary"}>
                        {report.acknowledgedAt ? "Acknowledged" : "Awaiting acknowledgment"}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-52 py-2.5">
                      <span className="block truncate">{report.barangayName}</span>
                    </TableCell>
                    <TableCell className="max-w-56 py-2.5 whitespace-normal text-muted-foreground">
                      {report.category}
                    </TableCell>
                    <TableCell className="py-2.5">
                      <Badge variant="secondary">{report.routedOffice}</Badge>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <span className="font-mono text-xs tabular-nums">{report.operationalPriority === null ? "—" : `${report.operationalPriority}/100`}</span>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <Badge variant="outline">{report.intakeState}</Badge>
                    </TableCell>
                    <TableCell className="py-2.5 text-xs text-muted-foreground">{formatSubmittedAgo(report.submittedAt)}</TableCell>
                    <TableCell className="py-2.5 pr-4 text-end">
                      <Link
                        className="inline-flex h-7 items-center rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"
                        href={`/admin/focal/intake/${report.reportId}`}
                      >
                        Review
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        <nav aria-label="Intake queue pages" className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2">
          <span aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
            {reports.length === 0 ? "0 reports" : `Showing ${offset + 1}–${Math.min(offset + PAGE_SIZE, reports.length)} of ${reports.length.toLocaleString()} reports`}
          </span>
          <div className="flex items-center gap-2">
            <Button className="h-10 md:h-8" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} size="sm" variant="outline">Previous</Button>
            <Button className="h-10 md:h-8" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)} size="sm" variant="outline">Next</Button>
          </div>
        </nav>
      </div>
    </div>
  );
}
