"use client";

import { useState } from "react";
import { ImageIcon, ImageOffIcon, TriangleAlertIcon } from "lucide-react";
import type { TicketReport } from "@/lib/types/admin-tickets";
import type { RelatedTicketCandidate } from "@/lib/types/admin-related-tickets";
import { SEVERITY_SCREENING_LABEL } from "@/lib/utils/ui/severity-screening";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import { FlagBadge } from "@/components/features/admin/flagged/FlagBadge";
import { moderationStatusLabel } from "@/components/features/admin/flagged/flagText";
import { ReportGroupingActions } from "@/components/features/admin/tickets/grouping/ReportGroupingActions";
import { ReportPhotoEvidence } from "@/components/features/admin/tickets/ReportPhotoEvidence";
import { cn } from "@/lib/utils";

// Per-report Remove / Move on a multi-report active ticket (manuscript
// revision Phase 3, step 3d). Remove's availability and the eligible Move
// targets come from the related-candidates response, which applies the
// server's own grouping rules for this viewer.
export interface ReportGrouping {
  ticketId: number;
  removeBlocked: string | null;
  moveTargets: RelatedTicketCandidate[];
  moveBlocked: string | null;
}

// The Evidence tab: with several reports, a compact report list beside the selected report, and only
// that report's photos at a time. Choosing a report is separate from choosing a photo inside its
// carousel. Every report stays mounted (hidden when not selected), so each keeps its own photo.
export function EvidenceBrowser({ reports, grouping }: { reports: TicketReport[]; grouping: ReportGrouping | null }) {
  const [chosenId, setChosenId] = useState(reports[0]?.id ?? null);
  // After a refresh that removed or moved the chosen report, fall back to the first.
  const selectedId = reports.some((r) => r.id === chosenId) ? chosenId : (reports[0]?.id ?? null);
  const many = reports.length > 1;

  return (
    <section aria-label="Citizen evidence" className="min-w-0 rounded-xl border border-border bg-card">
      <header className="flex min-h-11 items-center border-b border-border px-4 py-1.5">
        <h2 className="text-sm font-medium">Evidence &amp; reports ({reports.length})</h2>
      </header>
      {reports.length === 0 ? (
        <EmptyState className="px-4 py-8" icon={ImageOffIcon} title="No member reports on this ticket." />
      ) : (
        <div className={cn("min-w-0", many && "lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]")}>
          {many && (
            <ul aria-label="Reports on this ticket" className="flex flex-col gap-1 border-b border-border p-2 lg:border-r lg:border-b-0">
              {reports.map((report) => {
                const selected = report.id === selectedId;
                const flagCount = report.flags?.length ?? 0;
                return (
                  <li key={report.id}>
                    <button
                      aria-pressed={selected}
                      className={cn(
                        "flex w-full min-w-0 flex-col gap-1 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/60",
                        selected && "bg-accent hover:bg-accent",
                      )}
                      data-testid={`report-select-${report.id}`}
                      onClick={() => setChosenId(report.id)}
                      type="button"
                    >
                      <span className={cn("truncate text-[13px]", selected ? "font-semibold" : "font-medium")}>{report.title}</span>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span className="font-mono">{report.tracking_reference}</span>
                        <span>{report.citizen_severity}</span>
                        <span className="inline-flex items-center gap-0.5">
                          <ImageIcon aria-hidden="true" className="size-3" />
                          {report.attachments.length}
                          <span className="sr-only"> photos</span>
                        </span>
                        {flagCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-warning-ink">
                            <TriangleAlertIcon aria-hidden="true" className="size-3" />
                            {flagCount} {flagCount === 1 ? "flag" : "flags"}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="min-w-0">
            {reports.map((report) => (
              <ReportCard
                actions={
                  grouping && (
                    <ReportGroupingActions
                      moveBlocked={grouping.moveBlocked}
                      moveTargets={grouping.moveTargets}
                      removeBlocked={grouping.removeBlocked}
                      report={report}
                      ticketId={grouping.ticketId}
                    />
                  )
                }
                hidden={report.id !== selectedId}
                key={report.id}
                report={report}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function ReportCard({ report, actions, hidden }: { report: TicketReport; actions?: React.ReactNode; hidden: boolean }) {
  const flags = report.flags ?? [];
  return (
    <article className="min-w-0 px-4 py-4" data-testid={`report-card-${report.id}`} hidden={hidden}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold wrap-break-word">{report.title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            <span className="font-mono">{report.tracking_reference}</span> · Reported {new Date(report.created_at).toLocaleString()}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge className="gap-1" variant="outline">
            <span className="font-normal text-muted-foreground">Citizen severity</span>
            <span>{report.citizen_severity}</span>
          </Badge>
          {report.moderation_status && <Badge variant="outline">{moderationStatusLabel(report.moderation_status)}</Badge>}
          {flags.map((flag) => (
            <FlagBadge flag={flag} key={flag} />
          ))}
        </div>
      </div>
      {/* Manuscript revision Phase 3, step 3f: Focal's severity screening,
          read-only here. Advisory: the severity badge above is still the
          citizen's own. */}
      {report.severity_screening_status !== "NOT_REVIEWED" && (
        <p className="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground" data-testid={`report-screening-${report.id}`}>
          Focal screening: {SEVERITY_SCREENING_LABEL[report.severity_screening_status]}
          {report.severity_screening_remarks ? ` — “${report.severity_screening_remarks}”` : ""}
        </p>
      )}
      {report.description && <p className="mt-2 text-sm whitespace-pre-wrap wrap-break-word">{report.description}</p>}
      <div className="mt-3">
        <ReportPhotoEvidence report={report} />
      </div>
      {actions && <div className="mt-3 border-t border-border pt-3">{actions}</div>}
    </article>
  );
}
