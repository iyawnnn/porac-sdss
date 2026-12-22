"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TABLE_HEAD_CLASS } from "@/components/features/admin/shared/tableHead";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import type { FocalDashboardCounts, FocalDashboardReports } from "@/lib/types/admin-focal-dashboard";
import { metricDuration } from "@/lib/utils/metric-duration";
import { Button } from "@/components/ui/button";

function formatSubmittedAgo(at: string): string {
  const hours = (Date.now() - new Date(at).getTime()) / (1000 * 60 * 60);
  if (hours < 1) return "under an hour ago";
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// Municipality-wide intake monitoring, distinct from the operational MEO/
// MDRRMO dashboard — answers "what came in, has it been acknowledged/
// screened, and where was it routed," not work-order/resolved stats. No
// SLA/overdue-timer language: the manuscript does not establish an
// acknowledgment SLA.
export function FocalDashboard({ counts, reportsPage }: { counts: FocalDashboardCounts; reportsPage: FocalDashboardReports }) {
  const { newReports, unacknowledged, needsScreening, forwardedOrEscalated } = counts;
  const reports = reportsPage.items;
  const pageHref = (page: number) => `/admin/focal?page=${page}&pageSize=${reportsPage.pageSize}`;
  const figures = [
    ["Unacknowledged", unacknowledged],
    ["Needs Screening", needsScreening],
    ["New Reports", newReports],
    ["Forwarded / Escalated (history)", forwardedOrEscalated],
  ] as const;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Focal Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">Municipality-wide intake and acknowledgment.</p>
        </div>
        <Button asChild className="h-10 md:h-8" size="sm">
          <Link href="/admin/focal/intake">Open intake queue</Link>
        </Button>
      </div>

      <section className="rounded-xl border border-border bg-card">
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
          <h2 className="text-sm font-medium">Intake at a glance</h2>
          <Link className="inline-flex min-h-8 items-center rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground" href="/admin/focal/intake?flagged=true">
            Review flagged reports
          </Link>
        </div>
        <dl className="grid grid-cols-2 gap-4 p-4 lg:grid-cols-4" data-testid="focal-kpi-row">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
        <p className="min-h-11 border-t border-border px-4 py-2.5 text-sm text-muted-foreground">
          Median ticket acknowledgment time (last 30 days): <strong className="font-medium text-foreground tabular-nums">{metricDuration(counts.medianAcknowledgmentHours30d)}</strong>
        </p>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <header className="flex min-h-12 items-center border-b border-border px-4">
          <h2 className="text-sm font-medium">Recent Incoming Reports</h2>
        </header>
        <Table className="min-w-[700px] text-[13px]">
          <TableCaption className="sr-only">Incoming reports, newest first, with routing and Operational Priority.</TableCaption>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className={TABLE_HEAD_CLASS + " pl-4"} scope="col">Report</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Barangay</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Routed To</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Op. Priority</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Intake State</TableHead>
              <TableHead className={TABLE_HEAD_CLASS} scope="col">Submitted</TableHead>
              <TableHead className={TABLE_HEAD_CLASS + " pr-4 text-end"} scope="col">Review</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reports.length === 0 ? (
              <TableRow className="hover:bg-transparent"><TableCell className="p-0" colSpan={7}><EmptyState className="p-6" title="No incoming reports right now." /></TableCell></TableRow>
            ) : (
              reports.map((report) => {
                return (
                  <TableRow className="h-12 hover:bg-muted/40" key={report.reportId}>
                    <TableCell className="max-w-56 py-2.5 pl-4">
                      <Link
                        className="flex min-h-6 items-center font-medium hover:underline"
                        href={`/admin/focal/intake/${report.reportId}`}
                        title={report.category}
                      >
                        <span className="truncate">{report.category}</span>
                      </Link>
                      <div className="text-xs text-muted-foreground tabular-nums">{report.reportReference}</div>
                    </TableCell>
                    <TableCell className="max-w-40 py-2.5">
                      <span className="block truncate" title={report.barangayName}>{report.barangayName}</span>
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
                        className="inline-flex h-10 items-center md:h-7 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"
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
        <nav aria-label="Incoming reports pages" className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2">
          <span className="text-sm text-muted-foreground">{reportsPage.total.toLocaleString()} reports / Page {reportsPage.page} of {Math.max(1, Math.ceil(reportsPage.total / reportsPage.pageSize))}</span>
          <div className="flex gap-2">
            {reportsPage.page > 1 && <Button asChild className="h-10 md:h-8" size="sm" variant="outline"><Link href={pageHref(reportsPage.page - 1)}>Previous</Link></Button>}
            {reportsPage.page * reportsPage.pageSize < reportsPage.total && <Button asChild className="h-10 md:h-8" size="sm" variant="outline"><Link href={pageHref(reportsPage.page + 1)}>Next</Link></Button>}
          </div>
        </nav>
      </section>
    </div>
  );
}
