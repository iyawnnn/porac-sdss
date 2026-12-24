"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, ArrowUpRightIcon, InboxIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Hint } from "@/components/ui/tooltip";
import { TABLE_HEAD_CLASS } from "@/components/features/admin/shared/tableHead";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import type { FocalDashboardCounts, FocalDashboardReports } from "@/lib/types/admin-focal-dashboard";
import { metricDuration } from "@/lib/utils/metric-duration";
import type { FocalNextStep } from "@/lib/utils/focal-next-step";
import { CategoryLabel, IntakePager, IntakeStatePill, NextStepBadge, priorityText, SubmittedCell } from "./intakeUi";

export interface FocalQueueCounts { awaitingAck: number; needsScreening: number; flaggedActive: number }

function KpiLink({ label, value, note, href }: { label: string; value: string; note: string; href?: string }) {
  const body = (
    <Card className="h-full gap-1 p-4 transition-colors group-hover:bg-muted/40">
      <p className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
        {label}
        {href && <ArrowUpRightIcon aria-hidden="true" className="size-4 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />}
      </p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </Card>
  );
  return href
    ? <Link className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40" href={href}>{body}</Link>
    : body;
}

// Municipality-wide intake monitoring, distinct from the operational MEO/MDRRMO dashboard: what
// came in, whether it has been acknowledged and screened, and where it was routed. No SLA or
// overdue-timer language: the manuscript does not establish an acknowledgment SLA.
export function FocalDashboard({ counts, queue, reportsPage, steps }: { counts: FocalDashboardCounts; queue: FocalQueueCounts; reportsPage: FocalDashboardReports; steps: Record<number, FocalNextStep> }) {
  const router = useRouter();
  const reports = reportsPage.items;
  const goTo = (page: number, pageSize = reportsPage.pageSize) => router.push(`/admin/focal?page=${page}&pageSize=${pageSize}`, { scroll: false });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <h1 className="text-xl font-semibold tracking-tight">Focal Dashboard</h1>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="focal-kpi-row">
        <KpiLink href="/admin/focal/intake?state=New&ticket=active" label="Awaiting acknowledgment" note="New reports on active tickets" value={queue.awaitingAck.toLocaleString()} />
        <KpiLink href="/admin/focal/intake?screening=needed" label="Needs severity screening" note="Active tickets not yet screened" value={queue.needsScreening.toLocaleString()} />
        <KpiLink href="/admin/focal/intake?flagged=true&ticket=active" label="Flagged, still active" note="Integrity signals to review" value={queue.flaggedActive.toLocaleString()} />
        <KpiLink label="Median acknowledgment time" note="Tickets acknowledged in the last 30 days" value={metricDuration(counts.medianAcknowledgmentHours30d)} />
      </div>

      <section aria-labelledby="incoming-reports" className="overflow-hidden rounded-xl border border-border bg-card">
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-border px-4 py-1.5">
          <h2 className="text-sm font-medium" id="incoming-reports">Incoming reports</h2>
          <Button asChild className="h-8 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground max-md:h-10" size="sm" variant="ghost">
            <Link href="/admin/focal/intake">Open intake queue<ArrowRightIcon aria-hidden="true" className="size-3.5" /></Link>
          </Button>
        </header>
        <Table className="min-w-[860px] table-fixed text-[13px] [&_td]:px-3 [&_th]:px-3 [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4">
          <TableCaption className="sr-only">Incoming reports, newest first, with the intake step each still needs.</TableCaption>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className={`${TABLE_HEAD_CLASS} w-[15%]`} scope="col">Report</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[20%]`} scope="col">Category</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[12%]`} scope="col">Barangay</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[7%] text-center`} scope="col">Office</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[9%] text-center`} scope="col">Op. Priority</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[9%] text-center`} scope="col">Intake State</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[15%]`} scope="col">Next step</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[10%]`} scope="col">Submitted</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-12`} scope="col"><span className="sr-only">Review</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reports.length === 0 ? (
              <TableRow className="hover:bg-transparent"><TableCell className="p-0" colSpan={9}><EmptyState icon={InboxIcon} title="No incoming reports yet." /></TableCell></TableRow>
            ) : reports.map((report) => {
              const href = `/admin/focal/intake/${report.reportId}`;
              return (
                <TableRow className="h-12 hover:bg-muted/40" key={report.reportId}>
                  <TableCell className="py-1.5"><Link className="block truncate font-medium tabular-nums hover:text-primary hover:underline" href={href}>{report.reportReference}</Link></TableCell>
                  <TableCell className="py-1.5"><CategoryLabel category={report.category} /></TableCell>
                  <TableCell className="py-1.5"><span className="block truncate" title={report.barangayName}>{report.barangayName}</span></TableCell>
                  <TableCell className="py-1.5 text-center font-mono text-[11px] text-muted-foreground">{report.routedOffice}</TableCell>
                  <TableCell className="py-1.5 text-center font-mono font-semibold tabular-nums">{priorityText(report.operationalPriority)}</TableCell>
                  <TableCell className="py-1.5 text-center"><IntakeStatePill state={report.intakeState} /></TableCell>
                  <TableCell className="py-1.5 whitespace-normal">
                    {steps[report.reportId]
                      ? <NextStepBadge step={steps[report.reportId]} />
                      : <span className="text-xs text-muted-foreground" title="Submitted after this page loaded">Refresh to see</span>}
                  </TableCell>
                  <TableCell className="py-1.5"><SubmittedCell at={report.submittedAt} /></TableCell>
                  <TableCell className="py-1.5 text-center">
                    <Hint label="Open report">
                      <Button asChild className="size-7 text-muted-foreground hover:text-foreground max-md:size-10" size="icon" variant="ghost">
                        <Link aria-label={`Review ${report.reportReference}`} href={href}><ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={1.75} /></Link>
                      </Button>
                    </Hint>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <IntakePager
          label="Incoming reports pages"
          noun="reports"
          onPage={(page) => goTo(page)}
          onPageSize={(size) => goTo(1, size)}
          page={reportsPage.page}
          pageSize={reportsPage.pageSize}
          pageSizes={[10, 25, 50]}
          total={reportsPage.total}
        />
      </section>
    </div>
  );
}
