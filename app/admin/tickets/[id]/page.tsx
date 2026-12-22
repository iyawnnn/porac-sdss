import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { ApiError, apiGetOptional } from "@/lib/api-client";
import type {
  TicketDetail,
  TicketReport,
  TicketStatusHistoryRow,
  TicketReassignmentRow,
  TicketReferralRow,
  TicketPriorityContext,
  OperationalAssessment,
  TicketMergedInto,
  TicketCorrectionRow,
  TicketCitizenFeedback,
  TicketSeverity,
  HazardInformationView,
  RainfallContextView,
  TicketRoutingState,
  TicketReturnToReviewState,
} from "@/lib/types/admin-tickets";
import type { CorrectionAvailability } from "@/lib/types/admin-ticket-corrections";
import { isFinalWorkOrder, type WorkOrderRow } from "@/lib/types/admin-work-orders";
import type { RelatedTicketCandidate, RelatedTicketCandidates } from "@/lib/types/admin-related-tickets";
import { SEVERITY_SCREENING_LABEL } from "@/lib/utils/ui/severity-screening";
import { StatusPill } from "@/components/features/admin/shared/StatusPill";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";
import { FlagBadge } from "@/components/features/admin/flagged/FlagBadge";
import { moderationStatusLabel } from "@/components/features/admin/flagged/flagText";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { AssignmentPanel } from "@/components/features/admin/tickets/AssignmentPanel";
import { ReferralPanel } from "@/components/features/admin/tickets/ReferralPanel";
import { RejectTicketPanel } from "@/components/features/admin/tickets/RejectTicketPanel";
import { ReturnToReviewPanel } from "@/components/features/admin/tickets/ReturnToReviewPanel";
import { WorkOrdersPanel } from "@/components/features/admin/tickets/WorkOrdersPanel";
import { OperationalAssessmentPanel } from "@/components/features/admin/tickets/OperationalAssessmentPanel";
import { RelatedTicketsPanel } from "@/components/features/admin/tickets/RelatedTicketsPanel";
import { CitizenFeedbackCard } from "@/components/features/admin/tickets/CitizenFeedbackCard";
import { HazardInformationCard } from "@/components/features/admin/tickets/HazardInformationCard";
import { RainfallContextCard } from "@/components/features/admin/tickets/RainfallContextCard";
import { ReportGroupingActions } from "@/components/features/admin/tickets/grouping/ReportGroupingActions";
import { TicketCorrectionActions } from "@/components/features/admin/tickets/corrections/TicketCorrectionActions";
import TicketLocationMapLoader from "@/components/features/admin/tickets/TicketLocationMapLoader";
import { ReportPhotoEvidence } from "@/components/features/admin/tickets/ReportPhotoEvidence";
import { HorizontalStatusTracker } from "@/components/features/admin/tickets/HorizontalStatusTracker";
import { TicketDetailSkeleton } from "@/components/features/admin/tickets/TicketDetailSkeleton";

const NEXT_STATUS: Record<string, string> = {
  Reported: "Under Review",
  "Under Review": "In Progress",
  "In Progress": "Resolved",
};
const ACTIVE_STATUSES = ["Reported", "Under Review", "In Progress"];
// Appendix H resolution outcome (manuscript revision Phase 2, step 2b).
const RESOLUTION_OUTCOME_LABEL: Record<NonNullable<TicketDetail["resolution_outcome"]>, string> = {
  MUNICIPAL_ACTION_COMPLETED: "Municipal action completed",
  EXTERNAL_REFERRAL: "External referral",
};
// A Resolved ticket's outcome as shown (manuscript revision Phase 5, step 5c,
// decision 1): a legacy one — resolved before outcomes were recorded — says
// "Not recorded (legacy)", whatever migration 0036 stored for it (the API
// already sends null for it).
function outcomeLabel(ticket: TicketDetail): string {
  return ticket.resolution_legacy || !ticket.resolution_outcome ? "Not recorded (legacy)" : RESOLUTION_OUTCOME_LABEL[ticket.resolution_outcome];
}

interface TicketDetailResponse {
  ticket: TicketDetail;
  reports: TicketReport[];
  // Manuscript revision Phase 4, step 4a.
  severity: TicketSeverity;
  history: TicketStatusHistoryRow[];
  reassignments: TicketReassignmentRow[];
  referrals: TicketReferralRow[];
  // Manuscript revision Phase 3, step 3e.
  corrections: TicketCorrectionRow[];
  operationalAssessment: OperationalAssessment | null;
  // Manuscript revision Phase 3, step 3d.
  mergedInto: TicketMergedInto | null;
  mergedFrom: number[];
  // Manuscript revision Phase 3, step 3g.
  citizenFeedback: TicketCitizenFeedback;
  // Manuscript revision Phase 4, step 4b.
  hazardInformation: HazardInformationView;
  // Manuscript revision Phase 4, step 4c.
  rainfallContext: RainfallContextView;
  // Manuscript revision Phase 5, step 5a.
  routing: TicketRoutingState;
  // Manuscript revision Phase 5, step 5c.
  returnToReview: TicketReturnToReviewState;
}

// Per-report Remove / Move on a multi-report active ticket (manuscript
// revision Phase 3, step 3d). Remove's availability and the eligible Move
// targets come from the related-candidates response, which applies the
// server's own grouping rules for this viewer.
interface ReportGrouping {
  ticketId: number;
  removeBlocked: string | null;
  moveTargets: RelatedTicketCandidate[];
  moveBlocked: string | null;
}

async function TicketDetailData({ ticketId, from }: { ticketId: number; from: string | undefined }) {
  let data: TicketDetailResponse | null;
  let priorityContext: TicketPriorityContext | null = null;
  let workOrders: WorkOrderRow[] = [];
  try {
    // NestJS's GET /admin/tickets/:id recomputes before reading, matching
    // this page's original SSR behavior.
    data = await apiGetOptional<TicketDetailResponse>(`/admin/tickets/${ticketId}`, [401, 404]);
    if (data && ACTIVE_STATUSES.includes(data.ticket.status) && data.ticket.merged_into_ticket_id === null) {
      priorityContext = await apiGetOptional<TicketPriorityContext>(`/admin/tickets/${ticketId}/priority-context`, [401, 404]);
    }
    if (data) {
      const workOrdersResponse = await apiGetOptional<{ workOrders: WorkOrderRow[] }>(
        `/admin/work-orders?ticketId=${ticketId}`,
        [401, 404],
      );
      workOrders = workOrdersResponse?.workOrders ?? [];
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return <AdminAccessDenied />;
    return (
      <AdminErrorCard
        detail={err instanceof Error ? err.message : undefined}
        message="This ticket couldn't load live data from the API. The Dashboard and Ticket Queue are unaffected — try reloading this page in a moment."
        title="Ticket Detail Unavailable"
      />
    );
  }
  if (!data) notFound();

  // Suggested related tickets (manuscript revision Phase 3, step 3c), fetched
  // on their own so a failure only affects that panel.
  let related: RelatedTicketCandidates | null = null;
  try {
    related = await apiGetOptional<RelatedTicketCandidates>(`/admin/tickets/${ticketId}/related-candidates`, [401, 404]);
  } catch {
    related = null;
  }

  const { ticket, reports, severity, history, reassignments, referrals, corrections, operationalAssessment, mergedInto, mergedFrom, citizenFeedback, hazardInformation, rainfallContext, routing, returnToReview } = data;
  // A merged-away ticket stays viewable as history, with no actions
  // (manuscript revision Phase 3, step 3d; the API refuses them too).
  const mergedAway = ticket.merged_into_ticket_id !== null;
  // A Rejected ticket hides Reassign, New Work Order and Add Assessment
  // (manuscript revision Phase 5, step 5a), and its Work Orders are
  // read-only (step 5b). The API refuses all of them on it.
  const rejected = ticket.status === "Rejected";
  const grouping = reportGrouping(ticket, reports.length, related);

  // Category and location correction (manuscript revision Phase 3, step 3e),
  // only on an active ticket; fetched on its own so a failure only hides
  // the two buttons.
  let correction: CorrectionAvailability | null = null;
  if (!mergedAway && ACTIVE_STATUSES.includes(ticket.status)) {
    try {
      correction = await apiGetOptional<CorrectionAvailability>(`/admin/ticket-corrections/${ticketId}`, [401, 403, 404]);
    } catch {
      correction = null;
    }
  }
  // The citizens' originals, shown when they differ from the ticket's
  // current values (staff corrections change only the ticket).
  const citizenCategories = [...new Set(reports.map((r) => r.submitted_category))].filter((c) => c !== ticket.category);
  const movedPins = reports.filter((r) => r.pin_distance_m >= 1);

  // Only trust a same-origin queue URL forwarded from the ticket list —
  // never redirect off /admin/tickets based on an arbitrary query param.
  const backHref = from?.startsWith("/admin/tickets?") ? from : null;
  const nextStatus = NEXT_STATUS[ticket.status];
  const hasActiveWorkOrders = workOrders.some((order) => !isFinalWorkOrder(order.status));
  const primaryReport = reports[0] as TicketReport | undefined;
  let barangayGeometry = null;
  try {
    barangayGeometry = ticket.barangay_geojson ? JSON.parse(ticket.barangay_geojson) : null;
  } catch {
    barangayGeometry = null;
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          {/* Title and its status badges share one parent: the header's status is read from here. */}
          <div className="min-w-0 flex-1">
            <h1 className="min-w-0 wrap-break-word text-xl font-semibold tracking-tight">
              #{ticket.id} · {ticket.category}
              {primaryReport ? ` — ${primaryReport.title}` : ""}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusPill size="lg" status={ticket.status} />
              {ticket.status === "Resolved" && (
                <Badge className="bg-line-100 text-ink-700" data-testid="resolution-outcome" variant="outline">
                  Outcome: {outcomeLabel(ticket)}
                </Badge>
              )}
              <Badge className="bg-line-100 text-ink-700" variant="outline">
                Operational Priority — <span className="font-mono tabular-nums">{ticket.priority_index === null ? "—" : `${ticket.priority_index}/100`}</span>
              </Badge>
              {/* Only a dispute of the current resolution (manuscript revision
                  Phase 5, step 5c, decision 11). */}
              {ticket.disputed_at && ticket.disputed_current && (
                <Badge className="bg-danger-tint text-danger-ink" variant="outline">
                  Disputed {new Date(ticket.disputed_at).toLocaleDateString()}
                </Badge>
              )}
              {/* Old combined drainage ticket (migration 0035, handoff Decision 13);
                  a category correction clears it (manuscript revision Phase 3, step 3e). */}
              {ticket.category_review_required && (
                <Badge
                  className="border-warning-edge bg-warning-tint text-warning-ink"
                  title="Category from before the manuscript split; to be corrected by staff."
                  variant="outline"
                >
                  Category review needed
                </Badge>
              )}
            </div>
          </div>
          {backHref && (
            <Link className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground" href={backHref}>
              <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
              Back to ticket queue
            </Link>
          )}
        </div>
        <p className="mt-1.5 text-sm text-ink-500">
          {ticket.barangay_name} · {ticket.assigned_office}
          {ticket.initial_assigned_office !== ticket.assigned_office && <> · Initially routed to {ticket.initial_assigned_office}</>} ·{" "}
          {mergedAway ? (
            <>Reports moved to Ticket #{ticket.merged_into_ticket_id}</>
          ) : (
            <>
              {ticket.member_count} report{ticket.member_count === 1 ? "" : "s"}
            </>
          )}
          {primaryReport && <> · First reported {new Date(primaryReport.created_at).toLocaleString()}</>}
        </p>
        {citizenCategories.length > 0 && (
          <p className="mt-1 text-sm text-ink-700" data-testid="citizen-category">
            Citizen-reported category: {citizenCategories.join(", ")}
          </p>
        )}
        {correction && (
          <div className="mt-2">
            <TicketCorrectionActions afterMove="leave" availability={correction} />
          </div>
        )}
        {mergedFrom.length > 0 && (
          <p className="mt-1 text-sm text-ink-700" data-testid="merged-from">
            Includes reports merged from{" "}
            {mergedFrom.map((id, i) => (
              <span key={id}>
                {i > 0 && ", "}
                <Link className="text-primary hover:text-primary/80 hover:underline" href={`/admin/tickets/${id}`}>
                  Ticket #{id}
                </Link>
              </span>
            ))}
          </p>
        )}
        {!mergedAway && (
          <a className="mt-2 inline-flex min-h-8 items-center rounded-md text-sm text-muted-foreground underline-offset-4 hover:underline lg:hidden" href="#ticket-operations">
            Jump to operational actions
          </a>
        )}
      </header>

      {mergedInto && (
        <div className="rounded-lg border border-warning-edge bg-warning-tint p-4 text-sm text-warning-ink" data-testid="merged-into-banner" role="status">
          <p>
            Merged into{" "}
            <Link className="font-medium underline" href={`/admin/tickets/${mergedInto.ticketId}`}>
              Ticket #{mergedInto.ticketId}
            </Link>
            {mergedInto.mergedAt && <> on {new Date(mergedInto.mergedAt).toLocaleDateString()}</>}
            {mergedInto.mergedByName && <> by {mergedInto.mergedByName}</>}. Reason: {mergedInto.reason ?? "—"}
          </p>
          <p className="mt-1 text-xs">This ticket is read-only history. Its reports continue on Ticket #{mergedInto.ticketId}.</p>
        </div>
      )}

      <HorizontalStatusTracker
        createdAt={ticket.created_at}
        currentStatus={ticket.status}
        hasActiveWorkOrders={hasActiveWorkOrders}
        history={history}
        nextStatus={mergedAway ? undefined : nextStatus}
        readOnlyNote={mergedAway ? `Read-only: merged into Ticket #${ticket.merged_into_ticket_id}.` : undefined}
        ticketId={ticket.id}
      />

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <DetailPanel title="Citizen evidence">
            <EvidenceCard grouping={grouping} reportCount={reports.length} reports={reports} />
            <div className="px-4 py-3">
              <h3 className="mb-2 text-sm font-medium">Location</h3>
              {/* isolate keeps Leaflet's pane z-indexes below dialogs. */}
              <div className="isolate h-56 overflow-hidden rounded-lg border border-border">
                <TicketLocationMapLoader barangayGeoJson={barangayGeometry} lat={ticket.lat} lng={ticket.lng} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground" data-testid="ticket-location">
                {ticket.barangay_name} · {ticket.lat.toFixed(5)}, {ticket.lng.toFixed(5)}
              </p>
              {movedPins.map((r) => (
                <p className="mt-1 text-xs text-muted-foreground" data-testid="citizen-pin" key={r.id}>
                  Citizen pin{reports.length > 1 ? ` (${r.tracking_reference})` : ""}: {r.pin_lat.toFixed(5)}, {r.pin_lng.toFixed(5)} ·{" "}
                  {Math.round(r.pin_distance_m)} m from the ticket location
                </p>
              ))}
            </div>
            {ticket.disputed_at && (
              <div className="px-4 py-3">
                <h3 className="text-sm font-medium text-danger-ink">
                  Citizen reports issue not fixed{!ticket.disputed_current && " (an earlier resolution)"}
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">Disputed {new Date(ticket.disputed_at).toLocaleString()}</p>
                {ticket.dispute_reason && <p className="mt-2 wrap-break-word text-sm">{ticket.dispute_reason}</p>}
              </div>
            )}
            {(ticket.status === "Resolved" || citizenFeedback.responses.length > 0) && (
              <CitizenFeedbackCard feedback={citizenFeedback} />
            )}
          </DetailPanel>

          <DetailPanel title="System-generated information">
            <div className="px-4 py-3">
              <PriorityBreakdown priorityContext={priorityContext} reports={reports} severity={severity} ticket={ticket} />
            </div>
            {!mergedAway && (
              <div className="px-4 py-3">
                <RelatedTicketsPanel linkTo="ticket" related={related} />
              </div>
            )}
            <HazardInformationCard
              canRetry={!mergedAway && ACTIVE_STATUSES.includes(ticket.status)}
              hazard={hazardInformation}
              ticketId={ticket.id}
            />
            <RainfallContextCard rainfall={rainfallContext} ticketId={ticket.id} />
          </DetailPanel>

          <Card className="scroll-mt-16 gap-0 py-0" id="operational-assessment">
            <OperationalAssessmentPanel assessment={operationalAssessment} readOnly={mergedAway || rejected} ticketId={ticket.id} />
          </Card>

          {/* Staff decisions with their reasons: kept apart from the system-generated panel. */}
          <DetailPanel title="Timeline">
            <div className="px-4 py-3">
              <TicketTimeline
                corrections={corrections}
                createdAt={ticket.created_at}
                history={history}
                reassignments={reassignments}
                referrals={referrals}
              />
            </div>
          </DetailPanel>
        </div>

        <DetailPanel id="ticket-operations" title={mergedAway ? "Operations history" : "Operational actions"}>
          {!mergedAway && (
            <div className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-medium">Assignment</h3>
                <span className="text-xs text-muted-foreground">
                  {ticket.direct_responsibility ? "Direct responsibility" : "Referral — coordinate externally"}
                </span>
              </div>
              <AssignmentPanel
                blockedReason={routing.blockedReason}
                currentOffice={ticket.assigned_office as "MEO" | "MDRRMO"}
                hideWhenBlocked={rejected}
                ticketId={ticket.id}
              />
            </div>
          )}

          {!mergedAway && !ticket.direct_responsibility && (
            <div className="space-y-2 px-4 py-3">
              <h3 className="text-sm font-medium">Referral</h3>
              <ReferralPanel blockedReason={routing.blockedReason} hideWhenBlocked={rejected} ticketId={ticket.id} />
            </div>
          )}

          <div className="px-4 py-3">
            <WorkOrdersPanel
              hasAssessment={Boolean(operationalAssessment?.assessedConditions.trim())}
              initialWorkOrders={workOrders}
              office={ticket.assigned_office as "MEO" | "MDRRMO"}
              readOnly={mergedAway || rejected}
              ticketId={ticket.id}
            />
          </div>

          {ticket.status === "Resolved" && (
            <div className="px-4 py-3" data-testid="resolution-card">
              <h3 className="mb-2 text-sm font-medium">Resolution</h3>
              <dl className="space-y-1.5 text-sm">
                <div>
                  <dt className="text-xs text-ink-500">Outcome</dt>
                  <dd className="text-ink-900">{outcomeLabel(ticket)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-500">Resolution notes (shown to the citizen)</dt>
                  <dd className="wrap-break-word whitespace-pre-line text-ink-900">{ticket.resolution_notes?.trim() || "None recorded"}</dd>
                </div>
                {ticket.resolved_at && (
                  <div>
                    <dt className="text-xs text-ink-500">Resolved</dt>
                    <dd className="text-ink-900">
                      {new Date(ticket.resolved_at).toLocaleString()}
                      {ticket.resolved_by_name && <> by {ticket.resolved_by_name}</>}
                    </dd>
                  </div>
                )}
              </dl>
              {!mergedAway && returnToReview.available && (
                <div className="mt-4 border-t border-line-100 pt-3">
                  <h4 className="mb-2 text-sm font-medium">Return to Under Review</h4>
                  <ReturnToReviewPanel ticketId={ticket.id} />
                </div>
              )}
            </div>
          )}

          {ticket.resolution_image_url && primaryReport && (
            <BeforeAfterCard afterUrl={ticket.resolution_image_url} beforeUrl={primaryReport.image_url} notes={ticket.status === "Resolved" ? null : ticket.resolution_notes} title={primaryReport.title} />
          )}

          {!mergedAway && ACTIVE_STATUSES.includes(ticket.status) && (
            <div className="px-4 py-3">
              <RejectTicketPanel hasActiveWorkOrders={hasActiveWorkOrders} ticketId={ticket.id} />
            </div>
          )}
        </DetailPanel>
      </div>
    </div>
  );
}

export default async function TicketDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { id } = await params;
  const { from } = await searchParams;
  const ticketId = Number(id);

  return (
    <Suspense fallback={<TicketDetailSkeleton />}>
      <TicketDetailData from={from} ticketId={ticketId} />
    </Suspense>
  );
}

function reportGrouping(
  ticket: TicketDetail,
  reportCount: number,
  related: RelatedTicketCandidates | null,
): ReportGrouping | null {
  if (ticket.merged_into_ticket_id !== null || !ACTIVE_STATUSES.includes(ticket.status) || reportCount < 2) return null;
  const moveTargets = related?.candidates.filter((c) => c.blockedReasons.moveReportHere === null) ?? [];
  let moveBlocked: string | null = null;
  if (moveTargets.length === 0) {
    if (related === null) moveBlocked = "Possibly related tickets couldn't load, so there is no ticket to move it to.";
    else if (related.candidates.length === 0) moveBlocked = `No active ${ticket.category} ticket within ${related.radiusM} m to move it to.`;
    else moveBlocked = [...new Set(related.candidates.map((c) => c.blockedReasons.moveReportHere))].join(" ");
  }
  return {
    ticketId: ticket.id,
    removeBlocked: related?.viewed.blockedReasons.removeReport ?? null,
    moveTargets,
    moveBlocked,
  };
}

function DetailPanel({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 scroll-mt-16 rounded-xl border border-border bg-card" id={id}>
      <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">{title}</h2>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

function EvidenceCard({
  reportCount,
  reports,
  grouping,
}: {
  reportCount: number;
  reports: TicketReport[];
  grouping: ReportGrouping | null;
}) {
  return (
    <div>
      <h3 className="px-4 pt-3 text-sm font-medium">Evidence &amp; reports ({reportCount})</h3>
      <div className="divide-y divide-border">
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
            key={report.id}
            report={report}
          />
        ))}
        {reports.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">No member reports on this ticket.</p>}
      </div>
    </div>
  );
}

function ReportCard({ report, actions }: { report: TicketReport; actions?: ReactNode }) {
  const flags = report.flags ?? [];

  return (
    <article className="px-4 py-3" data-testid={`report-card-${report.id}`}>
      <h4 className="wrap-break-word text-sm font-medium">{report.title}</h4>
      <p className="font-mono text-xs text-muted-foreground">{report.tracking_reference}</p>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">{report.citizen_severity}</Badge>
        {report.moderation_status && <Badge variant="outline">{moderationStatusLabel(report.moderation_status)}</Badge>}
        {flags.map((flag) => (
          <FlagBadge flag={flag} key={flag} />
        ))}
      </div>
      {/* Manuscript revision Phase 3, step 3f: Focal's severity screening,
          read-only here. Advisory: the severity badge above is still the
          citizen's own. */}
      {report.severity_screening_status !== "NOT_REVIEWED" && (
        <p className="mt-1.5 text-xs text-ink-500" data-testid={`report-screening-${report.id}`}>
          Focal screening: {SEVERITY_SCREENING_LABEL[report.severity_screening_status]}
          {report.severity_screening_remarks ? ` — “${report.severity_screening_remarks}”` : ""}
        </p>
      )}
      {report.description && <p className="mt-2 wrap-break-word whitespace-pre-wrap text-sm">{report.description}</p>}
      <div className="mt-3">
        <ReportPhotoEvidence report={report} />
      </div>
      {actions}
    </article>
  );
}

function BeforeAfterCard({
  beforeUrl,
  afterUrl,
  notes,
  title,
}: {
  beforeUrl: string;
  afterUrl: string;
  notes: string | null;
  title: string;
}) {
  return (
    <div className="px-4 py-3">
      <h3 className="mb-3 text-sm font-medium">Before &amp; after resolution</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs font-medium text-ink-500">Before</p>
          <ImageLightbox alt={`Original hazard report photo for "${title}", before resolution`} src={beforeUrl} />
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-ink-500">After</p>
          <ImageLightbox alt={`Field team resolution proof photo for "${title}", after repair`} src={afterUrl} />
        </div>
      </div>
      {notes && <p className="mt-3 text-sm text-ink-700">{notes}</p>}
    </div>
  );
}

// Manuscript revision Phase 1, step 5: the Hazard Urgency card (score,
// elevation/rainfall/cluster bars, live rain rate) is retired. Operational
// Priority is the only system score shown. Its factor table needs the live
// priority context, which is only fetched while the ticket is active; a
// Resolved or Rejected ticket shows its last stored value without it.
function PriorityBreakdown({
  ticket,
  priorityContext,
  reports,
  severity,
}: {
  ticket: TicketDetail;
  priorityContext: TicketPriorityContext | null;
  reports: TicketReport[];
  severity: TicketSeverity;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Operational Priority (how soon to act)</h3>
        <Badge className="bg-line-100 text-ink-700" variant="outline">
          <span className="font-mono tabular-nums">{ticket.priority_index === null ? "—" : `${ticket.priority_index}/100`}</span>
        </Badge>
      </div>
      <p className="mt-2 text-xs text-ink-500">Administrative queue recommendation. Final action is determined through Operational Assessment.</p>
      {priorityContext && (
        <table className="mt-3 w-full border-collapse text-xs text-ink-700">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-muted-foreground">
              <th className="px-2 py-2 font-medium" scope="col">Factor</th>
              <th className="px-2 py-2 text-right font-medium" scope="col">Value</th>
              <th className="px-2 py-2 text-right font-medium" scope="col">Contribution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border font-mono tabular-nums">
            {[
              { label: "Citizen-reported severity weight", factor: priorityContext.breakdown.severityFactor, contribution: priorityContext.breakdown.severityContribution, note: priorityContext.breakdown.severity },
              { label: "Ticket age factor", factor: priorityContext.breakdown.ageFactor, contribution: priorityContext.breakdown.ageContribution, note: null },
              { label: "Barangay active density", factor: priorityContext.breakdown.spatialFactor, contribution: priorityContext.breakdown.spatialContribution, note: null },
            ].map((row) => (
              <tr key={row.label}>
                <td className="px-2 py-2 font-sans">
                  {row.label}
                  {row.note && <span className="ml-1 text-ink-400">({row.note})</span>}
                </td>
                <td className="px-2 text-right">{row.factor.toFixed(3)}</td>
                <td className="px-2 text-right">{row.contribution.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {/* Manuscript revision Phase 4, step 4a: how the ticket severity comes
          from its member reports, each keeping its citizen's own severity
          (a Critical report that does not decide the median stays listed). */}
      {severity.memberCount > 0 && (
        <div className="mt-4" data-testid="ticket-severity">
          <h4 className="text-sm font-medium">Ticket severity</h4>
          <p className="mt-1 text-sm text-ink-900" data-testid="ticket-severity-summary">
            Ticket severity = median of {severity.memberCount} {severity.memberCount === 1 ? "report" : "reports"}:{" "}
            {severity.label} <span className="font-mono tabular-nums text-ink-500">({severity.factor.toFixed(3)})</span>
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-xs text-ink-700">
            {reports.map((report) => (
              <li className="flex justify-between gap-2" data-testid={`ticket-severity-report-${report.id}`} key={report.id}>
                <span className="font-mono">{report.tracking_reference}</span>
                <span>{report.citizen_severity}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-ink-400">
            Each report keeps the severity its citizen chose. The label is the nearest level; halfway rounds up.
          </p>
        </div>
      )}
    </div>
  );
}

// Manuscript revision Phase 5, step 5c: a resolve recorded since migration
// 0046 shows its outcome and notes; a return to Under Review shows its reason
// and the ticket's latest referral at that moment (the referral itself also
// stays listed as its own "Referral recorded" line).
function historyDescription(h: TicketStatusHistoryRow): string {
  if (h.status === "Resolved" && h.resolution_outcome) {
    return `Resolved — ${RESOLUTION_OUTCOME_LABEL[h.resolution_outcome]}${h.resolution_notes ? `: ${h.resolution_notes}` : ""}`;
  }
  if (h.from_status === "Resolved" && h.status === "Under Review") {
    const referral = h.latest_referral_agency
      ? `. Latest referral: ${h.latest_referral_agency}${h.latest_referral_at ? ` (${new Date(h.latest_referral_at).toLocaleDateString()})` : ""}`
      : "";
    return `Returned to Under Review: ${h.reason ?? ""}${referral}`;
  }
  return `Status changed to ${h.status}`;
}

interface TimelineEntry {
  key: string;
  timestamp: string;
  description: string;
  actor: string | null;
}

function TicketTimeline({
  createdAt,
  history,
  reassignments,
  referrals,
  corrections,
}: {
  createdAt: string;
  history: TicketStatusHistoryRow[];
  reassignments: TicketReassignmentRow[];
  referrals: TicketReferralRow[];
  corrections: TicketCorrectionRow[];
}) {
  const entries: TimelineEntry[] = [
    { key: "created", timestamp: createdAt, description: "Ticket created (Reported)", actor: null },
    ...history.map((h, i) => ({ key: `status-${i}`, timestamp: h.changed_at, description: historyDescription(h), actor: h.admin_name })),
    ...reassignments.map((r, i) => ({
      key: `reassign-${i}`,
      timestamp: r.reassigned_at,
      description: `Reassigned from ${r.from_office} to ${r.to_office}${r.reason ? `. Reason: ${r.reason}` : ""}`,
      actor: r.admin_name,
    })),
    // Staff corrections (manuscript revision Phase 3, step 3e).
    ...corrections.map((c, i) => ({
      key: `correction-${i}`,
      timestamp: c.corrected_at,
      description: `${c.field === "category" ? "Category" : "Location"} corrected: ${c.old_value} → ${c.new_value}${c.reason ? `. Reason: ${c.reason}` : ""}`,
      actor: c.admin_name,
    })),
    ...referrals.map((r, i) => ({ key: `referral-${i}`, timestamp: r.referred_at, description: `Referral recorded — ${r.agency}${r.note ? `: ${r.note}` : ""}`, actor: r.admin_name })),
  ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  return (
    <ol className="space-y-3">
      {entries.map((entry) => (
        <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-3 last:border-0 last:pb-0" key={entry.key}>
          <p className="min-w-0 wrap-break-word text-sm">{entry.description}</p>
          <p className="text-xs text-muted-foreground">
            <time dateTime={entry.timestamp}>{new Date(entry.timestamp).toLocaleString()}</time>
            {entry.actor && <> · {entry.actor}</>}
          </p>
        </li>
      ))}
    </ol>
  );
}
