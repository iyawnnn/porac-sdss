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

// Evidence & Location: with several reports, a compact selector of them (reference, citizen
// severity, photo and flag counts), then the selected report's details across the full width, and
// below them its photos beside the ticket's location (about 55:45). Choosing a report is separate
// from choosing a photo inside its carousel. Every report stays mounted (hidden when not selected),
// so each keeps its own photo; the one location panel renders inside the selected report.
// 11fr/9fr is the 55:45 photo/map split.
const SPLIT = "grid divide-y divide-border lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:divide-x lg:divide-y-0";

export function EvidenceBrowser({
  reports,
  grouping,
  note,
  location,
}: {
  reports: TicketReport[];
  grouping: ReportGrouping | null;
  note?: React.ReactNode;
  location: React.ReactNode;
}) {
  const [chosenId, setChosenId] = useState(reports[0]?.id ?? null);
  // After a refresh that removed or moved the chosen report, fall back to the first.
  const selectedId = reports.some((r) => r.id === chosenId) ? chosenId : (reports[0]?.id ?? null);
  const many = reports.length > 1;

  return (
    <section aria-label="Citizen evidence" className="min-w-0 rounded-xl border border-border bg-card">
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-1.5">
        <h2 className="text-sm font-medium">Evidence &amp; reports ({reports.length})</h2>
        {note}
      </header>
      {reports.length === 0 ? (
        <div className={SPLIT}>
          <EmptyState className="px-4 py-8" icon={ImageOffIcon} title="No member reports on this ticket." />
          <div className="p-4">{location}</div>
        </div>
      ) : (
        <>
          {many && (
            <ul aria-label="Reports on this ticket" className="flex gap-1.5 overflow-x-auto border-b border-border px-4 py-2 [scrollbar-width:thin]">
              {reports.map((report) => {
                const selected = report.id === selectedId;
                const flagCount = report.flags?.length ?? 0;
                return (
                  <li className="shrink-0" key={report.id}>
                    <button
                      aria-label={`${report.tracking_reference}: ${report.title}`}
                      aria-pressed={selected}
                      className={cn(
                        "flex min-h-10 flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/40 motion-reduce:transition-none",
                        selected ? "border-foreground/70 bg-accent hover:bg-accent" : "border-border",
                      )}
                      data-testid={`report-select-${report.id}`}
                      onClick={() => setChosenId(report.id)}
                      title={report.title}
                      type="button"
                    >
                      <span className="font-mono text-xs font-medium">{report.tracking_reference}</span>
                      <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span>{report.citizen_severity}</span>
                        <span className="inline-flex items-center gap-0.5">
                          <ImageIcon aria-hidden="true" className="size-3" />
                          {report.attachments.length}
                        </span>
                        {flagCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-warning-ink">
                            <TriangleAlertIcon aria-hidden="true" className="size-3" />
                            {flagCount}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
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
              location={location}
              report={report}
            />
          ))}
        </>
      )}
    </section>
  );
}

function ReportCard({ report, actions, hidden, location }: { report: TicketReport; actions?: React.ReactNode; hidden: boolean; location: React.ReactNode }) {
  const flags = report.flags ?? [];
  return (
    <article className="min-w-0" data-testid={`report-card-${report.id}`} hidden={hidden}>
      <div className="space-y-2 border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold wrap-break-word">{report.title}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              <span className="font-mono">{report.tracking_reference}</span> · Reported {new Date(report.created_at).toLocaleString()}
            </p>
          </div>
          {actions}
        </div>
        <div aria-label="Report indicators" className="flex flex-wrap items-center gap-1.5" role="group">
          <Badge className="gap-1" variant="outline">
            <span className="font-normal text-muted-foreground">Citizen severity</span>
            <span>{report.citizen_severity}</span>
          </Badge>
          {report.moderation_status && <Badge variant="outline">{moderationStatusLabel(report.moderation_status)}</Badge>}
          {flags.map((flag) => (
            <FlagBadge flag={flag} key={flag} />
          ))}
        </div>
        {/* Manuscript revision Phase 3, step 3f: Focal's severity screening,
            read-only here. Advisory: the severity badge above is still the
            citizen's own. */}
        {report.severity_screening_status !== "NOT_REVIEWED" && (
          <p className="rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground" data-testid={`report-screening-${report.id}`}>
            Focal screening: {SEVERITY_SCREENING_LABEL[report.severity_screening_status]}
            {report.severity_screening_remarks ? ` — “${report.severity_screening_remarks}”` : ""}
          </p>
        )}
        {report.description && <p className="max-w-prose text-sm whitespace-pre-wrap wrap-break-word">{report.description}</p>}
      </div>
      <div className={SPLIT}>
        <div className="min-w-0 p-4">
          <ReportPhotoEvidence report={report} />
        </div>
        <div className="flex min-w-0 flex-col p-4">{!hidden && location}</div>
      </div>
    </article>
  );
}
