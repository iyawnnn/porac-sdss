import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeftRightIcon, ArrowRightIcon, CheckIcon, CirclePlusIcon, ImageOffIcon, PencilIcon, SendIcon, Undo2Icon, XIcon, type LucideIcon } from "lucide-react";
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
import { StatusPill, TICKET_STATUS_STYLE } from "@/components/features/admin/shared/StatusPill";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";
import { FlagBadge } from "@/components/features/admin/flagged/FlagBadge";
import { moderationStatusLabel } from "@/components/features/admin/flagged/flagText";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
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

async function TicketDetailData({ ticketId }: { ticketId: number }) {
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

  const nextStatus = NEXT_STATUS[ticket.status];
  const hasActiveWorkOrders = workOrders.some((order) => !isFinalWorkOrder(order.status));
  const primaryReport = reports[0] as TicketReport | undefined;
  let barangayGeometry = null;
  try {
    barangayGeometry = ticket.barangay_geojson ? JSON.parse(ticket.barangay_geojson) : null;
  } catch {
    barangayGeometry = null;
  }

  const priorityText = ticket.priority_index === null ? "—" : String(ticket.priority_index);
  const showResolutionPanel =
    ticket.status === "Resolved" || Boolean(ticket.disputed_at) || citizenFeedback.responses.length > 0 || Boolean(ticket.resolution_image_url && primaryReport);
  // Place the timeline in whichever column is shorter, so neither leaves a long empty run beside the
  // other. Rough units: a report ≈ 3, two Work Orders ≈ 1, two related candidates ≈ 1.
  // shortcut: a fixed count heuristic, measure rendered heights if panels grow very uneven.
  const primaryUnits = 3 + reports.length * 3 + Math.ceil(workOrders.length / 2) + (showResolutionPanel ? 3 : 0);
  const supportingUnits = 8 + Math.ceil((related?.candidates.length ?? 0) / 2);
  const timelineInPrimary = primaryUnits < supportingUnits;

  const timeline = (
    <Panel className="order-10 lg:order-none" title="Timeline">
      <div className="px-4 py-4">
        <TicketTimeline corrections={corrections} createdAt={ticket.created_at} history={history} reassignments={reassignments} referrals={referrals} />
      </div>
    </Panel>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          {/* Title and its status badges share one parent: the header's status is read from here. */}
          <div className="min-w-0 flex-1">
            <h1 className="min-w-0 text-xl font-semibold tracking-tight wrap-break-word">
              #{ticket.id} · {ticket.category}
              {primaryReport ? ` — ${primaryReport.title}` : ""}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusPill size="lg" status={ticket.status} />
              {ticket.status === "Resolved" && (
                <Badge className="bg-muted text-foreground" data-testid="resolution-outcome" variant="outline">
                  Outcome: {outcomeLabel(ticket)}
                </Badge>
              )}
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
                <Badge className="border-warning-edge bg-warning-tint text-warning-ink" title="Category from before the manuscript split; to be corrected by staff." variant="outline">
                  Category review needed
                </Badge>
              )}
            </div>
          </div>
          {/* A numeric queue recommendation, never a band (Decision-Support Design p. 75). */}
          <div className="flex shrink-0 flex-col items-end rounded-xl border border-border bg-card px-4 py-2" data-testid="header-priority">
            <span className="text-xs text-muted-foreground">Operational Priority</span>
            <span className="text-2xl/8 font-semibold tabular-nums">
              {priorityText}
              {ticket.priority_index !== null && <span className="text-sm font-normal text-muted-foreground">/100</span>}
            </span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-5">
          <MetaField label="Category">
            <span>{ticket.category}</span>
            {citizenCategories.length > 0 && (
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground" data-testid="citizen-category">
                Citizen-reported category: {citizenCategories.join(", ")}
              </span>
            )}
            {correction && (
              <span className="mt-2 block">
                <TicketCorrectionActions afterMove="leave" availability={correction} fields={["category"]} size="xs" />
              </span>
            )}
          </MetaField>
          <MetaField label="Barangay">{ticket.barangay_name}</MetaField>
          <MetaField label="Responsible office" testId="ticket-office">
            <span>{ticket.assigned_office}</span>
            {ticket.initial_assigned_office !== ticket.assigned_office && (
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Initially routed to {ticket.initial_assigned_office}</span>
            )}
          </MetaField>
          <MetaField label="Reports">
            {mergedAway ? (
              <span>Moved to Ticket #{ticket.merged_into_ticket_id}</span>
            ) : (
              <span className="tabular-nums">
                {ticket.member_count} report{ticket.member_count === 1 ? "" : "s"}
              </span>
            )}
            {mergedFrom.length > 0 && (
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground" data-testid="merged-from">
                Includes reports merged from{" "}
                {mergedFrom.map((id, i) => (
                  <span key={id}>
                    {i > 0 && ", "}
                    <Link className="text-primary hover:underline" href={`/admin/tickets/${id}`}>
                      Ticket #{id}
                    </Link>
                  </span>
                ))}
              </span>
            )}
          </MetaField>
          <MetaField className="max-lg:col-span-2" label="First reported">
            {primaryReport ? (
              <>
                <time dateTime={primaryReport.created_at}>{new Date(primaryReport.created_at).toLocaleString()}</time>
                <span className="mt-0.5 block font-mono text-xs font-normal text-muted-foreground">{primaryReport.tracking_reference}</span>
              </>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </MetaField>
        </dl>
      </header>

      {mergedInto && (
        <div className="rounded-xl border border-warning-edge bg-warning-tint px-4 py-3 text-sm text-warning-ink" data-testid="merged-into-banner" role="status">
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

      {/* Two columns from lg (about 60/40). Below lg the column wrappers dissolve (display: contents) and
          `order` sets one reading sequence: evidence, location, decision support, assessment, work, routing, history. */}
      <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          <Panel className="order-1 lg:order-none" label="Citizen evidence" title={`Evidence & reports (${reports.length})`}>
            <EvidenceList grouping={grouping} reports={reports} />
          </Panel>

          <section aria-label="Operational Assessment" className="order-5 min-w-0 scroll-mt-20 rounded-xl border border-border bg-card lg:order-none" id="operational-assessment">
            <OperationalAssessmentPanel assessment={operationalAssessment} readOnly={mergedAway || rejected} ticketId={ticket.id} />
          </section>

          <section aria-label="Work orders" className="order-6 min-w-0 scroll-mt-20 rounded-xl border border-border bg-card lg:order-none" id="ticket-operations">
            <WorkOrdersPanel
              hasAssessment={Boolean(operationalAssessment?.assessedConditions.trim())}
              initialWorkOrders={workOrders}
              office={ticket.assigned_office as "MEO" | "MDRRMO"}
              readOnly={mergedAway || rejected}
              ticketId={ticket.id}
            />
          </section>

          {showResolutionPanel && (
            <Panel className="order-9 lg:order-none" title="Resolution & citizen feedback">
              <div className="divide-y divide-border">
                {ticket.status === "Resolved" && (
                  <div className="px-4 py-3" data-testid="resolution-card">
                    <h3 className="mb-2 text-sm font-medium">Resolution</h3>
                    <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-muted-foreground">Outcome</dt>
                        <dd className="mt-0.5">{outcomeLabel(ticket)}</dd>
                      </div>
                      {ticket.resolved_at && (
                        <div>
                          <dt className="text-xs text-muted-foreground">Resolved</dt>
                          <dd className="mt-0.5">
                            {new Date(ticket.resolved_at).toLocaleString()}
                            {ticket.resolved_by_name && <> by {ticket.resolved_by_name}</>}
                          </dd>
                        </div>
                      )}
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">Resolution notes (shown to the citizen)</dt>
                        <dd className="mt-0.5 whitespace-pre-line wrap-break-word">{ticket.resolution_notes?.trim() || "None recorded"}</dd>
                      </div>
                    </dl>
                    {!mergedAway && returnToReview.available && (
                      <div className="mt-4 border-t border-border pt-3">
                        <h4 className="mb-2 text-sm font-medium">Return to Under Review</h4>
                        <ReturnToReviewPanel ticketId={ticket.id} />
                      </div>
                    )}
                  </div>
                )}

                {ticket.resolution_image_url && primaryReport && (
                  <BeforeAfterCard afterUrl={ticket.resolution_image_url} beforeUrl={primaryReport.image_url} notes={ticket.status === "Resolved" ? null : ticket.resolution_notes} title={primaryReport.title} />
                )}

                {ticket.disputed_at && (
                  <div className="px-4 py-3">
                    <h3 className="text-sm font-medium text-danger-ink">
                      Citizen reports issue not fixed{!ticket.disputed_current && " (an earlier resolution)"}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">Disputed {new Date(ticket.disputed_at).toLocaleString()}</p>
                    {ticket.dispute_reason && <p className="mt-2 text-sm wrap-break-word">{ticket.dispute_reason}</p>}
                  </div>
                )}

                {(ticket.status === "Resolved" || citizenFeedback.responses.length > 0) && <CitizenFeedbackCard feedback={citizenFeedback} />}
              </div>
            </Panel>
          )}

          {timelineInPrimary && timeline}
        </div>

        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          <Panel
            action={correction && <TicketCorrectionActions afterMove="leave" availability={correction} fields={["location"]} size="xs" />}
            className="order-2 lg:order-none"
            title="Location"
          >
            {/* isolate keeps Leaflet's pane z-indexes below dialogs. */}
            <div className="isolate h-60 border-b border-border">
              <TicketLocationMapLoader
                barangayGeoJson={barangayGeometry}
                citizenPins={movedPins.map((r) => ({ lat: r.pin_lat, lng: r.pin_lng, label: `Citizen pin ${r.tracking_reference}` }))}
                lat={ticket.lat}
                lng={ticket.lng}
              />
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3" data-testid="ticket-location">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Barangay</dt>{" "}
                <dd className="mt-0.5 text-sm font-medium wrap-break-word">{ticket.barangay_name}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">{movedPins.length > 0 ? "Ticket location" : "Coordinates"}</dt>{" "}
                <dd className="mt-0.5 font-mono text-sm tabular-nums">
                  {ticket.lat.toFixed(5)}, {ticket.lng.toFixed(5)}
                </dd>
              </div>
            </dl>
            {movedPins.length > 0 && (
              <div className="border-t border-border px-4 py-3">
                <h3 className="text-xs text-muted-foreground">Original citizen pin{movedPins.length > 1 ? "s" : ""}</h3>
                <ul className="mt-1 flex flex-col gap-1">
                  {movedPins.map((r) => (
                    <li className="text-xs" key={r.id}>
                      <p data-testid="citizen-pin">
                        Citizen pin{reports.length > 1 ? ` (${r.tracking_reference})` : ""}: {r.pin_lat.toFixed(5)}, {r.pin_lng.toFixed(5)} · {Math.round(r.pin_distance_m)} m from the ticket location
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <Panel
            action={<span className="text-xs text-muted-foreground">Advisory</span>}
            className="order-3 lg:order-none"
            title="System-generated information"
          >
            <div className="divide-y divide-border">
              <div className="px-4 py-3">
                <PriorityBreakdown priorityContext={priorityContext} reports={reports} severity={severity} ticket={ticket} />
              </div>
              <div>
                <p className="px-4 pt-3 text-[10px] font-bold tracking-[0.09em] text-muted-foreground uppercase">Advisory context</p>
                <HazardInformationCard canRetry={!mergedAway && ACTIVE_STATUSES.includes(ticket.status)} hazard={hazardInformation} ticketId={ticket.id} />
                <div className="border-t border-border">
                  <RainfallContextCard rainfall={rainfallContext} ticketId={ticket.id} />
                </div>
              </div>
            </div>
          </Panel>

          {!mergedAway && (
            <Panel
              action={<span className="text-xs text-muted-foreground">{ticket.direct_responsibility ? "Direct responsibility" : "Referral — coordinate externally"}</span>}
              className="order-7 lg:order-none"
              title="Assignment & routing"
            >
              <div className="divide-y divide-border">
                <div className="px-4 py-3">
                  <AssignmentPanel
                    blockedReason={routing.blockedReason}
                    currentOffice={ticket.assigned_office as "MEO" | "MDRRMO"}
                    hideWhenBlocked={rejected}
                    ticketId={ticket.id}
                  />
                </div>
                {!ticket.direct_responsibility && (
                  <div className="space-y-2 px-4 py-3">
                    <h3 className="text-sm font-medium">Referral</h3>
                    <ReferralPanel blockedReason={routing.blockedReason} hideWhenBlocked={rejected} ticketId={ticket.id} />
                  </div>
                )}
              </div>
            </Panel>
          )}

          {/* Rejection stays apart from the status ladder and from routing. */}
          {!mergedAway && ACTIVE_STATUSES.includes(ticket.status) && (
            <section aria-label="Reject ticket" className="order-8 min-w-0 rounded-xl border border-dashed border-border bg-card px-4 py-2 lg:order-none">
              <RejectTicketPanel hasActiveWorkOrders={hasActiveWorkOrders} ticketId={ticket.id} />
            </section>
          )}

          {!mergedAway && (
            <div className="order-4 min-w-0 lg:order-none">
              <RelatedTicketsPanel framed linkTo="ticket" related={related} />
            </div>
          )}

          {!timelineInPrimary && timeline}
        </div>
      </div>
    </div>
  );
}

// The way back to the (filtered) queue is the header's breadcrumb, which reads the `from` URL.
export default async function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ticketId = Number(id);

  return (
    <Suspense fallback={<TicketDetailSkeleton />}>
      <TicketDetailData ticketId={ticketId} />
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

function Panel({
  title,
  label,
  action,
  className,
  children,
}: {
  title: string;
  // The region's name when it differs from the visible title.
  label?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label ?? title} className={`min-w-0 scroll-mt-20 rounded-xl border border-border bg-card ${className ?? ""}`}>
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border px-4 py-1.5">
        <h2 className="text-sm font-medium">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function MetaField({ label, testId, className, children }: { label: string; testId?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 bg-card px-4 py-3 ${className ?? ""}`}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium wrap-break-word" data-testid={testId}>
        {children}
      </dd>
    </div>
  );
}

function EvidenceList({ reports, grouping }: { reports: TicketReport[]; grouping: ReportGrouping | null }) {
  if (reports.length === 0) {
    return <EmptyState className="px-4 py-8" icon={ImageOffIcon} title="No member reports on this ticket." />;
  }
  return (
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
          compact={reports.length > 1}
          key={report.id}
          report={report}
        />
      ))}
    </div>
  );
}

function ReportCard({ report, actions, compact }: { report: TicketReport; actions?: ReactNode; compact: boolean }) {
  const flags = report.flags ?? [];

  return (
    <article className="px-4 py-4" data-testid={`report-card-${report.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <h3 className="text-sm font-medium wrap-break-word">{report.title}</h3>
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
        <ReportPhotoEvidence compact={compact} report={report} />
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
  // The formula's documented weights (docs/triage-model.md); each contribution comes from the API.
  const rows = priorityContext
    ? [
        { label: "Citizen-reported severity weight", factor: priorityContext.breakdown.severityFactor, weight: 0.5, contribution: priorityContext.breakdown.severityContribution, note: priorityContext.breakdown.severity },
        { label: "Ticket age factor", factor: priorityContext.breakdown.ageFactor, weight: 0.25, contribution: priorityContext.breakdown.ageContribution, note: null },
        { label: "Barangay active density", factor: priorityContext.breakdown.spatialFactor, weight: 0.25, contribution: priorityContext.breakdown.spatialContribution, note: null },
      ]
    : [];
  const total = rows.reduce((sum, row) => sum + row.contribution, 0);
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium">Operational Priority (how soon to act)</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Administrative queue recommendation. Final action is determined through Operational Assessment.</p>
        </div>
        <p className="shrink-0 text-xl/7 font-semibold tabular-nums">
          {ticket.priority_index === null ? "—" : ticket.priority_index}
          {ticket.priority_index !== null && <span className="text-xs font-normal text-muted-foreground">/100</span>}
        </p>
      </div>
      {priorityContext ? (
        <>
          <table className="mt-3 w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-1.5 pr-2 font-medium" scope="col">Factor</th>
                <th className="px-2 py-1.5 text-right font-medium" scope="col">Value</th>
                <th className="px-2 py-1.5 text-right font-medium" scope="col">Weight</th>
                <th className="py-1.5 pl-2 text-right font-medium" scope="col">Contribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 pr-2">
                    {row.label}
                    {row.note && <span className="ml-1 text-muted-foreground">({row.note})</span>}
                  </td>
                  <td className="px-2 text-right font-mono whitespace-nowrap">{row.factor.toFixed(3)}</td>
                  <td className="px-2 text-right font-mono whitespace-nowrap text-muted-foreground">× {row.weight.toFixed(2)}</td>
                  <td className="pl-2 text-right font-mono">{row.contribution.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border font-medium">
                <th className="py-2 pr-2 text-left font-medium" colSpan={3} scope="row">Weighted total</th>
                <td className="pl-2 text-right font-mono tabular-nums">{total.toFixed(3)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="mt-1.5 text-[11px] text-muted-foreground">Operational Priority = 1 + 99 × weighted total, rounded and kept within 1–100.</p>
        </>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Last recorded value. The factor breakdown is shown while the ticket is active.</p>
      )}
      {/* Manuscript revision Phase 4, step 4a: how the ticket severity comes
          from its member reports, each keeping its citizen's own severity
          (a Critical report that does not decide the median stays listed). */}
      {severity.memberCount > 0 && (
        <div className="mt-4 rounded-lg bg-muted/50 px-3 py-2.5" data-testid="ticket-severity">
          <h4 className="text-xs font-medium text-muted-foreground">Ticket severity</h4>
          <p className="mt-0.5 text-sm" data-testid="ticket-severity-summary">
            Ticket severity = median of {severity.memberCount} {severity.memberCount === 1 ? "report" : "reports"}:{" "}
            {severity.label} <span className="font-mono text-muted-foreground tabular-nums">({severity.factor.toFixed(3)})</span>
          </p>
          {reports.length > 1 && (
            <ul className="mt-2 flex flex-col gap-1 border-t border-border pt-2 text-xs">
              {reports.map((report) => (
                <li className="flex justify-between gap-2" data-testid={`ticket-severity-report-${report.id}`} key={report.id}>
                  <span className="font-mono text-muted-foreground">{report.tracking_reference}</span>
                  <span>{report.citizen_severity}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1.5 text-[11px] text-muted-foreground">Each report keeps the severity its citizen chose. The label is the nearest level; halfway rounds up.</p>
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

// The kinds of event the ticket's history holds, each with its own mark on the timeline.
type TimelineKind = "created" | "status" | "resolved" | "returned" | "rejected" | "reassigned" | "corrected" | "referral";
const TIMELINE_MARK: Record<TimelineKind, { icon: LucideIcon; label: string; ink?: string }> = {
  created: { icon: CirclePlusIcon, label: "Created" },
  status: { icon: ArrowRightIcon, label: "Status change" },
  resolved: { icon: CheckIcon, label: "Resolution", ink: TICKET_STATUS_STYLE.Resolved.ink },
  returned: { icon: Undo2Icon, label: "Returned to review" },
  rejected: { icon: XIcon, label: "Rejection", ink: TICKET_STATUS_STYLE.Rejected.ink },
  reassigned: { icon: ArrowLeftRightIcon, label: "Routing" },
  corrected: { icon: PencilIcon, label: "Correction" },
  referral: { icon: SendIcon, label: "Referral" },
};

function historyKind(h: TicketStatusHistoryRow): TimelineKind {
  if (h.status === "Resolved") return "resolved";
  if (h.status === "Rejected") return "rejected";
  if (h.from_status === "Resolved" && h.status === "Under Review") return "returned";
  return "status";
}

interface TimelineEntry {
  key: string;
  kind: TimelineKind;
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
    { key: "created", kind: "created" as const, timestamp: createdAt, description: "Ticket created (Reported)", actor: null },
    ...history.map((h, i) => ({ key: `status-${i}`, kind: historyKind(h), timestamp: h.changed_at, description: historyDescription(h), actor: h.admin_name })),
    ...reassignments.map((r, i) => ({
      key: `reassign-${i}`,
      kind: "reassigned" as const,
      timestamp: r.reassigned_at,
      description: `Reassigned from ${r.from_office} to ${r.to_office}${r.reason ? `. Reason: ${r.reason}` : ""}`,
      actor: r.admin_name,
    })),
    // Staff corrections (manuscript revision Phase 3, step 3e).
    ...corrections.map((c, i) => ({
      key: `correction-${i}`,
      kind: "corrected" as const,
      timestamp: c.corrected_at,
      description: `${c.field === "category" ? "Category" : "Location"} corrected: ${c.old_value} → ${c.new_value}${c.reason ? `. Reason: ${c.reason}` : ""}`,
      actor: c.admin_name,
    })),
    ...referrals.map((r, i) => ({ key: `referral-${i}`, kind: "referral" as const, timestamp: r.referred_at, description: `Referral recorded — ${r.agency}${r.note ? `: ${r.note}` : ""}`, actor: r.admin_name })),
  ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  return (
    <ol className="flex flex-col">
      {entries.map((entry, i) => {
        const mark = TIMELINE_MARK[entry.kind];
        const Icon = mark.icon;
        return (
          <li className="relative flex gap-3 pb-4 last:pb-0" key={entry.key}>
            {i < entries.length - 1 && <span aria-hidden="true" className="absolute top-7 bottom-0 left-3.5 w-px -translate-x-1/2 bg-border" />}
            <span
              aria-hidden="true"
              className="relative flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground"
              style={mark.ink ? { color: mark.ink, borderColor: mark.ink } : undefined}
            >
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-[10px] font-bold tracking-[0.09em] text-muted-foreground uppercase">{mark.label}</p>
              <p className="mt-0.5 text-sm wrap-break-word">{entry.description}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                <time dateTime={entry.timestamp}>{new Date(entry.timestamp).toLocaleString()}</time>
                {entry.actor && <> · {entry.actor}</>}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
