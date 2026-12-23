import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Geometry } from "geojson";
import { ArrowLeftRightIcon, ArrowRightIcon, Building2Icon, CheckIcon, ChevronDownIcon, CirclePlusIcon, MapPinIcon, PencilIcon, SendIcon, Undo2Icon, XIcon, type LucideIcon } from "lucide-react";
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
import type { RelatedTicketCandidates } from "@/lib/types/admin-related-tickets";
import { StatusPill, TICKET_STATUS_STYLE } from "@/components/features/admin/shared/StatusPill";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { Badge } from "@/components/ui/badge";
import { PhotoGallery } from "@/components/ui/PhotoGallery";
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
import { EvidenceBrowser, type ReportGrouping } from "@/components/features/admin/tickets/detail/EvidenceBrowser";
import { TabLink, TicketWorkspace } from "@/components/features/admin/tickets/detail/TicketWorkspace";
import { TicketCorrectionActions } from "@/components/features/admin/tickets/corrections/TicketCorrectionActions";
import TicketLocationMapLoader from "@/components/features/admin/tickets/TicketLocationMapLoader";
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

  const activeWorkOrders = workOrders.filter((order) => !isFinalWorkOrder(order.status)).length;
  const canAct = !mergedAway && !rejected;
  const hasAssessment = Boolean(operationalAssessment?.assessedConditions.trim());
  const flaggedReports = reports.filter((r) => (r.flags?.length ?? 0) > 0).length;
  const hasRecords = ticket.status === "Resolved" || Boolean(ticket.disputed_at) || citizenFeedback.responses.length > 0 || Boolean(ticket.resolution_image_url && primaryReport);

  // Current-state notes for the Overview, each pointing to where it is handled. Only what applies.
  const attention: { key: string; tone: "warning" | "danger" | "info"; text: ReactNode; link?: ReactNode }[] = [];
  if (ticket.disputed_at && ticket.disputed_current) {
    attention.push({ key: "dispute", tone: "danger", text: <>A citizen reports the issue is not fixed (disputed {new Date(ticket.disputed_at).toLocaleDateString()}).</>, link: <TabLink tab="activity" target="dispute">View dispute</TabLink> });
  }
  if (ticket.category_review_required) {
    attention.push({ key: "category", tone: "warning", text: "This category is from before the manuscript split and needs staff review." });
  }
  if (canAct && ACTIVE_STATUSES.includes(ticket.status) && !hasAssessment) {
    attention.push({ key: "assessment", tone: "info", text: "No Operational Assessment yet. Work orders need one first.", link: <TabLink tab="operations" target="operational-assessment">Go to Operational Assessment</TabLink> });
  }
  if (flaggedReports > 0) {
    attention.push({ key: "flags", tone: "warning", text: `${flaggedReports} of ${reports.length} report${reports.length === 1 ? " has" : "s have"} integrity flags to review.`, link: <TabLink tab="evidence">Review evidence</TabLink> });
  }

  const header = (
    <>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        {/* Title and its status badges share one parent: the header's status is read from here. */}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight wrap-break-word">
            #{ticket.id} · {ticket.category}
          </h1>
          {primaryReport && primaryReport.title !== ticket.category && <p className="mt-0.5 truncate text-sm text-muted-foreground" title={primaryReport.title}>{primaryReport.title}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            <StatusPill size="lg" status={ticket.status} />
            {ticket.status === "Resolved" && (
              <Badge className="bg-muted text-foreground" data-testid="resolution-outcome" variant="outline">
                Outcome: {outcomeLabel(ticket)}
              </Badge>
            )}
            {/* Only a dispute of the current resolution (manuscript revision Phase 5, step 5c, decision 11). */}
            {ticket.disputed_at && ticket.disputed_current && (
              <Badge className="bg-danger-tint text-danger-ink" variant="outline">
                Disputed {new Date(ticket.disputed_at).toLocaleDateString()}
              </Badge>
            )}
            {/* Old combined drainage ticket (migration 0035, handoff Decision 13); a category correction clears it. */}
            {ticket.category_review_required && (
              <Badge className="border-warning-edge bg-warning-tint text-warning-ink" title="Category from before the manuscript split; to be corrected by staff." variant="outline">
                Category review needed
              </Badge>
            )}
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Building2Icon aria-hidden="true" className="size-4" />
              <span className="sr-only">Responsible office: </span>
              <span className="text-foreground" data-testid="ticket-office">
                {ticket.assigned_office}
                {ticket.initial_assigned_office !== ticket.assigned_office && <span className="text-muted-foreground"> · Initially routed to {ticket.initial_assigned_office}</span>}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <MapPinIcon aria-hidden="true" className="size-4" />
              <span className="sr-only">Barangay: </span>
              <span className="text-foreground">{ticket.barangay_name}</span>
            </span>
          </div>
        </div>
        {/* A numeric queue recommendation, never a band (Decision-Support Design p. 75). */}
        <div className="flex shrink-0 flex-col items-end rounded-xl border border-border bg-card px-3.5 py-1.5" data-testid="header-priority">
          <span className="text-xs text-muted-foreground">Operational Priority</span>
          <span className="text-xl/7 font-semibold tabular-nums">
            {ticket.priority_index === null ? "—" : ticket.priority_index}
            {ticket.priority_index !== null && <span className="text-xs font-normal text-muted-foreground">/100</span>}
          </span>
        </div>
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
        workOrdersLink={<TabLink className="self-start" tab="operations" target="work-orders">Go to Work Orders ({activeWorkOrders} active)</TabLink>}
      />
    </>
  );

  const overview = (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        {attention.length > 0 && (
          <section aria-label="Current state" className="min-w-0 rounded-xl border border-border bg-card">
            <ul className="divide-y divide-border">
              {attention.map((item) => (
                <li className="flex items-start gap-2.5 px-4 py-2.5" key={item.key}>
                  <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${item.tone === "danger" ? "bg-danger-ink" : item.tone === "warning" ? "bg-warning-ink" : "bg-primary"}`} />
                  <div className="min-w-0 flex-1 text-sm">
                    <p>{item.text}</p>
                    {item.link}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Panel title="Summary">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3.5 px-4 py-3.5">
            <Field className="col-span-2" label="Category">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span>{ticket.category}</span>
                {correction && <TicketCorrectionActions afterMove="leave" availability={correction} fields={["category"]} size="xs" />}
              </span>
              {citizenCategories.length > 0 && (
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground" data-testid="citizen-category">
                  Citizen-reported category: {citizenCategories.join(", ")}
                </span>
              )}
            </Field>
            <Field label="Reports">
              {mergedAway ? `Moved to Ticket #${ticket.merged_into_ticket_id}` : `${ticket.member_count} report${ticket.member_count === 1 ? "" : "s"}`}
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
            </Field>
            <Field label="First reported">
              {primaryReport ? <time dateTime={primaryReport.created_at}>{new Date(primaryReport.created_at).toLocaleString()}</time> : "—"}
            </Field>
            <Field label="Responsibility">{ticket.direct_responsibility ? "Direct responsibility" : "Referral — coordinate externally"}</Field>
            <Field label="Ticket severity">{severity.memberCount > 0 ? severity.label : "—"}</Field>
            <Field label="Operational Assessment">
              {operationalAssessment ? (
                <>Recorded {new Date(operationalAssessment.updatedAt).toLocaleDateString()}</>
              ) : (
                <span className="text-muted-foreground">Not recorded</span>
              )}
            </Field>
            <Field label="Work orders">
              {workOrders.length === 0 ? <span className="text-muted-foreground">None</span> : `${activeWorkOrders} active · ${workOrders.length} total`}
            </Field>
          </dl>
        </Panel>

        {primaryReport && primaryReport.attachments.length > 0 && (
          <Panel action={<TabLink tab="evidence">View all evidence</TabLink>} title="Evidence preview">
            <div className="flex flex-col gap-3 p-4 sm:flex-row">
              <PhotoGallery
                className="overflow-hidden rounded-lg bg-muted sm:w-52 sm:shrink-0"
                label={`Main photo for report ${primaryReport.tracking_reference}`}
                layout="carousel"
                mainClassName="h-36"
                photos={[...primaryReport.attachments]
                  .sort((a, b) => a.position - b.position)
                  .slice(0, 1)
                  .map((photo) => ({ src: photo.image_url, alt: `Main evidence photo for "${primaryReport.title}"` }))}
              />
              <div className="min-w-0 text-sm">
                <p className="font-medium wrap-break-word">{primaryReport.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <span className="font-mono">{primaryReport.tracking_reference}</span> · Citizen severity {primaryReport.citizen_severity}
                </p>
                {primaryReport.description && <p className="mt-2 line-clamp-3 text-muted-foreground">{primaryReport.description}</p>}
                <p className="mt-2 text-xs text-muted-foreground">
                  {primaryReport.attachments.length} photo{primaryReport.attachments.length === 1 ? "" : "s"}
                  {reports.length > 1 && <> · {reports.length - 1} more report{reports.length === 2 ? "" : "s"} on this ticket</>}
                </p>
              </div>
            </div>
          </Panel>
        )}
      </div>

      <LocationPanel
        barangayGeometry={barangayGeometry}
        correction={correction}
        movedPins={movedPins}
        multipleReports={reports.length > 1}
        ticket={ticket}
      />
    </div>
  );

  const decisionSupport = (
    <section aria-label="System-generated information" className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <Panel action={<span className="text-xs text-muted-foreground">System-generated</span>} title="Operational Priority">
        <div className="px-4 py-3.5">
          <PriorityBreakdown priorityContext={priorityContext} reports={reports} severity={severity} ticket={ticket} />
        </div>
      </Panel>
      <div className="flex min-w-0 flex-col gap-4">
        <Panel action={<span className="text-xs text-muted-foreground">Advisory</span>} title="Advisory context">
          <HazardInformationCard canRetry={!mergedAway && ACTIVE_STATUSES.includes(ticket.status)} hazard={hazardInformation} ticketId={ticket.id} />
          <div className="border-t border-border">
            <RainfallContextCard rainfall={rainfallContext} ticketId={ticket.id} />
          </div>
        </Panel>
        {/* A merged-away ticket is history: no grouping suggestions. */}
        {!mergedAway && <RelatedTicketsPanel framed linkTo="ticket" related={related} />}
      </div>
    </section>
  );

  const operations = (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <section aria-label="Operational Assessment" className="min-w-0 scroll-mt-20 rounded-xl border border-border bg-card outline-none" id="operational-assessment">
          <OperationalAssessmentPanel assessment={operationalAssessment} readOnly={mergedAway || rejected} ticketId={ticket.id} />
        </section>
        <section aria-label="Work orders" className="min-w-0 scroll-mt-20 rounded-xl border border-border bg-card outline-none" id="work-orders">
          <WorkOrdersPanel hasAssessment={hasAssessment} initialWorkOrders={workOrders} office={ticket.assigned_office as "MEO" | "MDRRMO"} readOnly={mergedAway || rejected} ticketId={ticket.id} />
        </section>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {mergedAway ? (
          <Panel title="Assignment & routing">
            <p className="px-4 py-3 text-sm text-muted-foreground">Read-only history: routing continues on Ticket #{ticket.merged_into_ticket_id}.</p>
          </Panel>
        ) : (
          <Panel action={<span className="text-xs text-muted-foreground">{ticket.direct_responsibility ? "Direct responsibility" : "Referral"}</span>} title="Assignment & routing">
            <div className="px-4 py-3">
              <AssignmentPanel blockedReason={routing.blockedReason} currentOffice={ticket.assigned_office as "MEO" | "MDRRMO"} hideWhenBlocked={rejected} ticketId={ticket.id} />
            </div>
            {!ticket.direct_responsibility && (
              <div className="space-y-2 border-t border-border px-4 py-3">
                <h3 className="text-sm font-medium">Referral</h3>
                <ReferralPanel blockedReason={routing.blockedReason} hideWhenBlocked={rejected} ticketId={ticket.id} />
              </div>
            )}
          </Panel>
        )}

        {!mergedAway && ticket.status === "Resolved" && returnToReview.available && (
          <Panel title="Return to Under Review">
            <div className="px-4 py-3">
              <ReturnToReviewPanel ticketId={ticket.id} />
            </div>
          </Panel>
        )}

        {/* Rejection stays apart from the status ladder and from routing. */}
        {!mergedAway && ACTIVE_STATUSES.includes(ticket.status) && (
          <section aria-label="Reject ticket" className="min-w-0 rounded-xl border border-dashed border-border bg-card px-4 py-2">
            <RejectTicketPanel hasActiveWorkOrders={hasActiveWorkOrders} ticketId={ticket.id} />
          </section>
        )}
      </div>
    </div>
  );

  const timeline = (
    <Panel title="Timeline">
      <div className="px-4 py-4">
        <TicketTimeline corrections={corrections} createdAt={ticket.created_at} history={history} reassignments={reassignments} referrals={referrals} />
      </div>
    </Panel>
  );

  const activity = hasRecords ? (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {timeline}
      <div className="flex min-w-0 flex-col gap-4">
        {ticket.status === "Resolved" && (
          <Panel title="Resolution">
            <div className="px-4 py-3" data-testid="resolution-card">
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
                <TabLink className="mt-2" tab="operations">Return to Under Review is available in Operations</TabLink>
              )}
            </div>
          </Panel>
        )}

        {ticket.resolution_image_url && primaryReport && (
          <Panel title="Before & after resolution">
            <BeforeAfterCard afterUrl={ticket.resolution_image_url} beforeUrl={primaryReport.image_url} notes={ticket.status === "Resolved" ? null : ticket.resolution_notes} title={primaryReport.title} />
          </Panel>
        )}

        {ticket.disputed_at && (
          <section aria-label="Dispute" className="min-w-0 scroll-mt-20 rounded-xl border border-border bg-card px-4 py-3 outline-none" id="dispute">
            <h3 className="text-sm font-medium text-danger-ink">
              Citizen reports issue not fixed{!ticket.disputed_current && " (an earlier resolution)"}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">Disputed {new Date(ticket.disputed_at).toLocaleString()}</p>
            {ticket.dispute_reason && <p className="mt-2 text-sm wrap-break-word">{ticket.dispute_reason}</p>}
          </section>
        )}

        {(ticket.status === "Resolved" || citizenFeedback.responses.length > 0) && (
          <section aria-label="Citizen feedback" className="min-w-0 rounded-xl border border-border bg-card">
            <CitizenFeedbackCard feedback={citizenFeedback} />
          </section>
        )}
      </div>
    </div>
  ) : (
    <div className="max-w-3xl">{timeline}</div>
  );

  return (
    <TicketWorkspace
      header={header}
      tabs={[
        { value: "overview", label: "Overview", content: overview },
        { value: "evidence", label: "Evidence", count: reports.length, content: <EvidenceBrowser grouping={grouping} reports={reports} /> },
        { value: "decision-support", label: "Decision support", content: decisionSupport },
        { value: "operations", label: "Operations", count: activeWorkOrders > 0 ? activeWorkOrders : undefined, content: operations },
        { value: "activity", label: "Activity", content: activity },
      ]}
    />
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

function Panel({ title, action, className, children }: { title: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`min-w-0 rounded-xl border border-border bg-card ${className ?? ""}`}>
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border px-4 py-1.5">
        <h2 className="text-sm font-medium">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${className ?? ""}`}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium wrap-break-word">{children}</dd>
    </div>
  );
}

// The map in the approved citizen styling, the barangay and coordinates, Correct location…, and each
// citizen's original pin where it differs from the ticket location (one inline, several in a list
// that expands).
function LocationPanel({
  ticket,
  barangayGeometry,
  correction,
  movedPins,
  multipleReports,
}: {
  ticket: TicketDetail;
  barangayGeometry: Geometry | null;
  correction: CorrectionAvailability | null;
  movedPins: TicketReport[];
  multipleReports: boolean;
}) {
  const pinLine = (r: TicketReport) =>
    `Citizen pin${multipleReports ? ` (${r.tracking_reference})` : ""}: ${r.pin_lat.toFixed(5)}, ${r.pin_lng.toFixed(5)} · ${Math.round(r.pin_distance_m)} m from the ticket location`;
  return (
    <Panel action={correction && <TicketCorrectionActions afterMove="leave" availability={correction} fields={["location"]} size="xs" />} title="Location">
      {/* isolate keeps Leaflet's pane z-indexes below dialogs. */}
      <div className="isolate h-72 border-b border-border">
        <TicketLocationMapLoader
          barangayGeoJson={barangayGeometry}
          citizenPins={movedPins.map((r) => ({ lat: r.pin_lat, lng: r.pin_lng, label: `Citizen pin ${r.tracking_reference}` }))}
          lat={ticket.lat}
          lng={ticket.lng}
        />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 px-4 py-3" data-testid="ticket-location">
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
      {movedPins.length === 1 && (
        <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground" data-testid="citizen-pin">
          {pinLine(movedPins[0])}
        </p>
      )}
      {movedPins.length > 1 && (
        <details className="group border-t border-border">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-4 text-xs font-medium hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
            Original citizen pins ({movedPins.length})
            <ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {movedPins.map((r) => (
              <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-2 text-xs" key={r.id}>
                <span className="sr-only" data-testid="citizen-pin">{pinLine(r)}</span>
                <span aria-hidden="true" className="min-w-0">
                  <span className="block font-mono text-muted-foreground">{r.tracking_reference}</span>
                  <span className="font-mono tabular-nums">{r.pin_lat.toFixed(5)}, {r.pin_lng.toFixed(5)}</span>
                </span>
                <span aria-hidden="true" className="self-center text-muted-foreground tabular-nums">{Math.round(r.pin_distance_m)} m away</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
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
