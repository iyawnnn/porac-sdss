import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Geometry } from "geojson";
import { ArrowLeftRightIcon, ArrowRightIcon, Building2Icon, CheckIcon, ChevronDownIcon, CirclePlusIcon, ClipboardCheckIcon, GaugeIcon, MapPinIcon, PencilIcon, SendIcon, Undo2Icon, WrenchIcon, XIcon, type LucideIcon } from "lucide-react";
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
import { AssignmentPanel } from "@/components/features/admin/tickets/AssignmentPanel";
import { ReferralPanel } from "@/components/features/admin/tickets/ReferralPanel";
import { RejectTicketDialog } from "@/components/features/admin/tickets/RejectTicketDialog";
import { ReturnToReviewPanel } from "@/components/features/admin/tickets/ReturnToReviewPanel";
import { WorkOrdersPanel } from "@/components/features/admin/tickets/WorkOrdersPanel";
import { OperationalAssessmentPanel } from "@/components/features/admin/tickets/OperationalAssessmentPanel";
import { RelatedTicketsPanel } from "@/components/features/admin/tickets/RelatedTicketsPanel";
import { ActivityTimeline } from "@/components/features/admin/shared/ActivityTimeline";
import { CitizenFeedbackCard } from "@/components/features/admin/tickets/CitizenFeedbackCard";
import { HazardInformationCard } from "@/components/features/admin/tickets/HazardInformationCard";
import { RainfallContextCard } from "@/components/features/admin/tickets/RainfallContextCard";
import { EvidenceBrowser, type ReportGrouping } from "@/components/features/admin/tickets/detail/EvidenceBrowser";
import { TabLink, TicketWorkspace } from "@/components/features/admin/tickets/detail/TicketWorkspace";
import { TicketCorrectionActions } from "@/components/features/admin/tickets/corrections/TicketCorrectionActions";
import TicketLocationMapLoader from "@/components/features/admin/tickets/TicketLocationMapLoader";
import { TicketStatusAction } from "@/components/features/admin/tickets/TicketStatusAction";
import { TicketStageTracker } from "@/components/features/admin/tickets/detail/TicketStageTracker";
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
  const isActive = ACTIVE_STATUSES.includes(ticket.status);
  const hasAssessment = Boolean(operationalAssessment?.assessedConditions.trim());
  const hasRecords = ticket.status === "Resolved" || Boolean(ticket.disputed_at) || citizenFeedback.responses.length > 0 || Boolean(ticket.resolution_image_url && primaryReport);

  const latestReferral = referrals.at(-1);
  const header = (
    <>
      <header className="min-w-0 rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-3 px-4 py-3.5 md:flex-row md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1 space-y-2">
            {/* Title and its status badges share one parent: the header's status is read from here. */}
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <h1 className="text-xl/7 font-semibold tracking-tight wrap-break-word">
                #{ticket.id} · {ticket.category}
              </h1>
              <StatusPill status={ticket.status} />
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
              {/* A recorded referral is history, not a status: the ladder above it is unchanged. */}
              {latestReferral && !mergedAway && (
                <Badge className="gap-1" title={`Referral recorded ${new Date(latestReferral.referred_at).toLocaleDateString()}`} variant="outline">
                  <SendIcon aria-hidden="true" className="size-3" />
                  Referred to {latestReferral.agency}
                </Badge>
              )}
              {/* Old combined drainage ticket (migration 0035, handoff Decision 13); a category correction clears it. */}
              {ticket.category_review_required && (
                <Badge className="border-warning-edge bg-warning-tint text-warning-ink" title="Category from before the manuscript split; to be corrected by staff." variant="outline">
                  Category review needed
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <MetaItem icon={MapPinIcon} label="Barangay">
                {ticket.barangay_name}
              </MetaItem>
              <MetaItem icon={Building2Icon} label="Responsible office">
                <span data-testid="ticket-office">
                  {ticket.assigned_office}
                  {ticket.initial_assigned_office !== ticket.assigned_office && <span className="text-muted-foreground"> · Initially routed to {ticket.initial_assigned_office}</span>}
                </span>
              </MetaItem>
              {/* A numeric queue recommendation, never a band (Decision-Support Design p. 75). */}
              <MetaItem icon={GaugeIcon} label="">
                <span className="inline-flex items-baseline gap-1.5" data-testid="header-priority">
                  <span className="text-muted-foreground">Operational Priority</span>{" "}
                  <span className="font-semibold tabular-nums">
                    {ticket.priority_index === null ? "—" : ticket.priority_index}
                    {ticket.priority_index !== null && <span className="text-xs font-normal text-muted-foreground">/100</span>}
                  </span>
                </span>
              </MetaItem>
            </div>
            {citizenCategories.length > 0 && (
              <p className="text-xs text-muted-foreground" data-testid="citizen-category">
                Citizen-reported category: {citizenCategories.join(", ")}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-start gap-2 md:justify-end">
            {correction && <TicketCorrectionActions afterMove="leave" availability={correction} menu />}
            <TicketStatusAction
              currentStatus={ticket.status}
              hasActiveWorkOrders={hasActiveWorkOrders}
              nextStatus={mergedAway ? undefined : nextStatus}
              readOnlyNote={mergedAway ? `Read-only: merged into Ticket #${ticket.merged_into_ticket_id}.` : undefined}
              ticketId={ticket.id}
              workOrdersLink={
                <TabLink tab="operations" target="work-orders">
                  Go to Work Orders ({activeWorkOrders} active)
                </TabLink>
              }
            />
          </div>
        </div>
        <div className="border-t border-border px-4 pt-3 pb-2.5">
          <div className="mx-auto max-w-3xl">
            <TicketStageTracker createdAt={ticket.created_at} history={history} status={ticket.status} />
          </div>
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
    </>
  );

  const evidence = (
    <EvidenceBrowser
        grouping={grouping}
        note={
          mergedFrom.length > 0 && (
            <p className="text-xs text-muted-foreground" data-testid="merged-from">
              Includes reports merged from{" "}
              {mergedFrom.map((id, i) => (
                <span key={id}>
                  {i > 0 && ", "}
                  <Link className="text-primary hover:underline" href={`/admin/tickets/${id}`}>
                    Ticket #{id}
                  </Link>
                </span>
              ))}
            </p>
          )
        }
        location={
          <LocationPanel
            barangayGeometry={barangayGeometry}
            locationCorrections={corrections.filter((c) => c.field === "location")}
            movedPins={movedPins}
            multipleReports={reports.length > 1}
            ticket={ticket}
          />
        }
        reports={reports}
      />
  );

  const decisionSupport = (
    <section aria-label="System-generated information" className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <PriorityAnalysis priorityContext={priorityContext} reports={reports} severity={severity} ticket={ticket} />
      <div className="flex min-w-0 flex-col gap-4">
        <Panel title="Advisory context">
          <HazardInformationCard canRetry={!mergedAway && isActive} hazard={hazardInformation} ticketId={ticket.id} />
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
    <div className="flex min-w-0 flex-col gap-4">
      {canAct && isActive && (
        <WorkflowGuide
          activeWorkOrders={activeWorkOrders}
          assessedAt={hasAssessment ? (operationalAssessment?.updatedAt ?? null) : null}
          nextStatus={nextStatus}
          totalWorkOrders={workOrders.length}
        />
      )}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-label="Operational Assessment" className="min-w-0 scroll-mt-28 rounded-xl border border-border bg-card outline-none" id="operational-assessment">
          <OperationalAssessmentPanel assessment={operationalAssessment} readOnly={mergedAway || rejected} ticketId={ticket.id} />
        </section>
        {mergedAway ? (
          <Panel title="Assignment & routing">
            <p className="px-4 py-3 text-sm text-muted-foreground">Read-only history: routing continues on Ticket #{ticket.merged_into_ticket_id}.</p>
          </Panel>
        ) : (
          <Panel
            action={<span className="text-xs text-muted-foreground">{ticket.direct_responsibility ? "Direct responsibility" : "Referral — coordinate externally"}</span>}
            title="Assignment & routing"
          >
            <div className="px-4 py-3">
              <AssignmentPanel blockedReason={routing.blockedReason} currentOffice={ticket.assigned_office as "MEO" | "MDRRMO"} hideWhenBlocked={rejected} ticketId={ticket.id} />
            </div>
            {!ticket.direct_responsibility && (
              <div className="space-y-2 border-t border-border px-4 py-3">
                <h3 className="text-sm font-medium">Referral</h3>
                <ReferralPanel blockedReason={routing.blockedReason} hideWhenBlocked={rejected} ticketId={ticket.id} />
              </div>
            )}
            {ticket.status === "Resolved" && returnToReview.available && (
              <div className="space-y-2 border-t border-border px-4 py-3">
                <h3 className="text-sm font-medium">Return to Under Review</h3>
                <ReturnToReviewPanel ticketId={ticket.id} />
              </div>
            )}
            {/* Rejection stays apart from the status ladder; it confirms in its own dialog. */}
            {isActive && (
              <div className="border-t border-border px-4 py-2.5">
                <RejectTicketDialog hasActiveWorkOrders={hasActiveWorkOrders} ticketId={ticket.id} />
              </div>
            )}
          </Panel>
        )}
      </div>
      <section aria-label="Work orders" className="min-w-0 scroll-mt-28 overflow-hidden rounded-xl border border-border bg-card outline-none" id="work-orders">
        <WorkOrdersPanel hasAssessment={hasAssessment} initialWorkOrders={workOrders} office={ticket.assigned_office as "MEO" | "MDRRMO"} readOnly={mergedAway || rejected} ticketId={ticket.id} />
      </section>
    </div>
  );

  const timeline = (
    <Panel title="Timeline">
      <TicketTimeline
        assessment={operationalAssessment}
        corrections={corrections}
        createdAt={ticket.created_at}
        history={history}
        reassignments={reassignments}
        referrals={referrals}
        workOrders={workOrders}
      />
    </Panel>
  );

  const activity = hasRecords ? (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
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
                      {formatWhen(ticket.resolved_at)}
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
                <TabLink className="mt-2" tab="operations">
                  Return to Under Review is available in Operations
                </TabLink>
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
          <section aria-label="Dispute" className="min-w-0 scroll-mt-28 rounded-xl border border-border bg-card px-4 py-3 outline-none" id="dispute">
            <h3 className="text-sm font-medium text-danger-ink">
              Citizen reports issue not fixed{!ticket.disputed_current && " (an earlier resolution)"}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">Disputed {formatWhen(ticket.disputed_at)}</p>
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
    <div className="max-w-4xl">{timeline}</div>
  );

  return (
    <TicketWorkspace
      header={header}
      tabs={[
        { value: "evidence", label: "Evidence & Location", count: reports.length > 1 ? reports.length : undefined, content: evidence },
        { value: "decision-support", label: "Decision Support", content: decisionSupport },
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

// One header fact: an icon, a screen-reader label and the value.
function MetaItem({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      {label && <span className="sr-only">{label}:</span>}
      <span className="min-w-0 wrap-break-word">{children}</span>
    </span>
  );
}

const formatWhen = (iso: string) => new Date(iso).toLocaleString();

// Operations, as one guided path: the current step of assessment → work orders → status, from
// the same rules the API enforces (work orders need an assessment; resolving needs no active ones).
function WorkflowGuide({
  assessedAt,
  activeWorkOrders,
  totalWorkOrders,
  nextStatus,
}: {
  assessedAt: string | null;
  activeWorkOrders: number;
  totalWorkOrders: number;
  nextStatus: string | undefined;
}) {
  const steps = [
    {
      key: "assessment",
      label: "Operational Assessment",
      done: assessedAt !== null,
      detail: assessedAt ? `Recorded ${new Date(assessedAt).toLocaleDateString()}` : "Not recorded yet",
      target: "operational-assessment",
    },
    {
      key: "work-orders",
      label: "Work orders",
      done: assessedAt !== null && totalWorkOrders > 0 && activeWorkOrders === 0,
      detail: totalWorkOrders === 0 ? "None created" : activeWorkOrders > 0 ? `${activeWorkOrders} active of ${totalWorkOrders}` : `All ${totalWorkOrders} closed`,
      target: "work-orders",
    },
    {
      key: "status",
      label: nextStatus === "Resolved" ? "Resolve ticket" : nextStatus ? `Advance to ${nextStatus}` : "Status",
      done: false,
      detail: nextStatus === "Resolved" && activeWorkOrders > 0 ? "Waiting on active work orders" : "Use the button in the header",
      target: null,
    },
  ];
  const current = steps.findIndex((step) => !step.done);
  return (
    <nav aria-label="Workflow steps" className="rounded-xl border border-border bg-card">
      <ol className="grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {steps.map((step, i) => {
          const isCurrent = i === current;
          const body = (
            <>
              <span
                aria-hidden="true"
                className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                  step.done ? "bg-foreground text-background" : isCurrent ? "border border-foreground text-foreground" : "border border-border text-muted-foreground"
                }`}
              >
                {step.done ? <CheckIcon className="size-3" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className={`block text-sm ${isCurrent ? "font-medium" : ""}`}>
                  {step.label}
                  {step.done && <span className="sr-only"> (done)</span>}
                  {isCurrent && <span className="sr-only"> (next step)</span>}
                </span>
                <span className="block text-xs text-muted-foreground">{step.detail}</span>
              </span>
            </>
          );
          return (
            <li aria-current={isCurrent ? "step" : undefined} className="min-w-0" key={step.key}>
              {step.target ? (
                <TabLink className="flex min-h-14 w-full items-center gap-2.5 px-4 py-2 font-normal text-foreground hover:bg-muted/40 hover:no-underline" tab="operations" target={step.target}>
                  {body}
                </TabLink>
              ) : (
                <div className="flex min-h-14 items-center gap-2.5 px-4 py-2">{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// The map in the approved citizen styling, the barangay and coordinates, and each citizen's
// original pin where it differs from the ticket location (one inline, several in a list that
// expands). Correct location… lives in the header's Correct details menu.
function LocationPanel({
  ticket,
  barangayGeometry,
  movedPins,
  multipleReports,
  locationCorrections,
}: {
  ticket: TicketDetail;
  barangayGeometry: Geometry | null;
  movedPins: TicketReport[];
  multipleReports: boolean;
  locationCorrections: TicketCorrectionRow[];
}) {
  const lastCorrection = locationCorrections.at(-1);
  const pinLine = (r: TicketReport) =>
    `Citizen pin${multipleReports ? ` (${r.tracking_reference})` : ""}: ${r.pin_lat.toFixed(5)}, ${r.pin_lng.toFixed(5)} · ${Math.round(r.pin_distance_m)} m from the ticket location`;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <h3 className="text-xs font-medium text-muted-foreground">Location</h3>
      {/* isolate keeps Leaflet's pane z-indexes below dialogs. On desktop the map grows to the
          evidence column's height, within 18–32rem; below lg it keeps its own height. Leaflet
          re-measures on resize (TicketLocationMap's ResizeObserver). */}
      <div className="isolate h-64 overflow-hidden rounded-lg border border-border sm:h-72 lg:h-auto lg:max-h-[32rem] lg:min-h-72 lg:flex-1">
        <TicketLocationMapLoader
          barangayGeoJson={barangayGeometry}
          citizenPins={movedPins.map((r) => ({ lat: r.pin_lat, lng: r.pin_lng, label: `Citizen pin ${r.tracking_reference}` }))}
          lat={ticket.lat}
          lng={ticket.lng}
        />
      </div>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-3" data-testid="ticket-location">
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Barangay</dt>{" "}
          <dd className="mt-0.5 text-[13px]/5 font-medium wrap-break-word">{ticket.barangay_name}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">{movedPins.length > 0 ? "Ticket location" : "Coordinates"}</dt>{" "}
          <dd className="mt-0.5 font-mono text-xs/5 whitespace-nowrap tabular-nums">
            {ticket.lat.toFixed(5)}, {ticket.lng.toFixed(5)}
          </dd>
        </div>
      </dl>
      {lastCorrection && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Location corrected</span> by {lastCorrection.admin_name} on {new Date(lastCorrection.corrected_at).toLocaleDateString()}
          {locationCorrections.length > 1 && ` (${locationCorrections.length} corrections, see Activity)`}
        </p>
      )}
      {movedPins.length === 1 && (
        <p className="text-xs text-muted-foreground" data-testid="citizen-pin">
          {pinLine(movedPins[0])}
        </p>
      )}
      {movedPins.length > 1 && (
        <details className="group rounded-lg border border-border">
          <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 text-xs font-medium outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
            Original citizen pins ({movedPins.length})
            <ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {movedPins.map((r) => (
              <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2 text-xs" key={r.id}>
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
    </div>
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
function PriorityAnalysis({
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
  const num = "px-3 text-right font-mono tabular-nums whitespace-nowrap";
  return (
    <section aria-labelledby="priority-heading" className="min-w-0 rounded-xl border border-border bg-card">
      <header className="flex items-start justify-between gap-4 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-medium" id="priority-heading">Operational Priority (how soon to act)</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Administrative queue recommendation. Final action is determined through Operational Assessment.</p>
        </div>
        <p className="shrink-0 text-2xl/7 font-semibold tabular-nums">
          {ticket.priority_index === null ? "—" : ticket.priority_index}
          {ticket.priority_index !== null && <span className="text-xs font-normal text-muted-foreground">/100</span>}
        </p>
      </header>
      {priorityContext ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] border-collapse text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left text-[10px] font-bold tracking-[0.09em] text-muted-foreground uppercase">
                <th className="h-9 px-4 font-bold" scope="col">Factor</th>
                <th className="h-9 px-3 text-right font-bold" scope="col">Value</th>
                <th className="h-9 px-3 text-right font-bold" scope="col">Weight</th>
                <th className="h-9 pr-4 pl-3 text-right font-bold" scope="col">Contribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="px-4 py-2.5">
                    {row.label}
                    {row.note && <span className="ml-1 text-xs text-muted-foreground">({row.note})</span>}
                  </td>
                  <td className={num}>{row.factor.toFixed(3)}</td>
                  <td className={`${num} text-muted-foreground`}>× {row.weight.toFixed(2)}</td>
                  <td className={`${num} pr-4`}>{row.contribution.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border font-medium">
                <th className="px-4 py-2.5 text-left font-medium" colSpan={3} scope="row">Weighted total</th>
                <td className={`${num} pr-4`}>{total.toFixed(3)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">Operational Priority = 1 + 99 × weighted total, rounded and kept within 1–100.</p>
        </div>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">Last recorded value. The factor breakdown is shown while the ticket is active.</p>
      )}
      {/* Manuscript revision Phase 4, step 4a: how the ticket severity comes
          from its member reports, each keeping its citizen's own severity
          (a Critical report that does not decide the median stays listed). */}
      {severity.memberCount > 0 && (
        <div className="border-t border-border px-4 py-3" data-testid="ticket-severity">
          <h3 className="text-xs font-medium text-muted-foreground">Ticket severity</h3>
          <p className="mt-0.5 text-sm" data-testid="ticket-severity-summary">
            Ticket severity = median of {severity.memberCount} {severity.memberCount === 1 ? "report" : "reports"}:{" "}
            {severity.label} <span className="font-mono text-muted-foreground tabular-nums">({severity.factor.toFixed(3)})</span>
          </p>
          {reports.length > 1 && (
            <ul className="mt-2 grid gap-x-6 text-xs sm:grid-cols-2">
              {reports.map((report) => (
                <li className="flex justify-between gap-2 border-b border-border py-1.5" data-testid={`ticket-severity-report-${report.id}`} key={report.id}>
                  <span className="font-mono text-muted-foreground">{report.tracking_reference}</span>
                  <span>{report.citizen_severity}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Each report keeps the severity its citizen chose. The label is the nearest level; halfway rounds up.</p>
        </div>
      )}
    </section>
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
type TimelineKind = "created" | "status" | "resolved" | "returned" | "rejected" | "reassigned" | "corrected" | "referral" | "assessment" | "work-order";
const TIMELINE_MARK: Record<TimelineKind, { icon: LucideIcon; label: string; ink?: string }> = {
  created: { icon: CirclePlusIcon, label: "Created" },
  status: { icon: ArrowRightIcon, label: "Status change" },
  resolved: { icon: CheckIcon, label: "Resolution", ink: TICKET_STATUS_STYLE.Resolved.ink },
  returned: { icon: Undo2Icon, label: "Returned to review" },
  rejected: { icon: XIcon, label: "Rejection", ink: TICKET_STATUS_STYLE.Rejected.ink },
  reassigned: { icon: ArrowLeftRightIcon, label: "Routing" },
  corrected: { icon: PencilIcon, label: "Correction" },
  referral: { icon: SendIcon, label: "Referral" },
  assessment: { icon: ClipboardCheckIcon, label: "Assessment" },
  "work-order": { icon: WrenchIcon, label: "Work order" },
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
  assessment,
  workOrders,
}: {
  createdAt: string;
  history: TicketStatusHistoryRow[];
  reassignments: TicketReassignmentRow[];
  referrals: TicketReferralRow[];
  corrections: TicketCorrectionRow[];
  assessment: OperationalAssessment | null;
  workOrders: WorkOrderRow[];
}) {
  // Assessment and Work Order events come from their own records' timestamps (only the latest
  // assessment edit is kept, so earlier edits do not appear).
  const assessmentEntries: TimelineEntry[] = assessment
    ? [
        { key: "assessment-created", kind: "assessment", timestamp: assessment.createdAt, description: "Operational Assessment recorded", actor: assessment.assessedByName },
        ...(assessment.updatedAt !== assessment.createdAt
          ? [{ key: "assessment-updated", kind: "assessment" as const, timestamp: assessment.updatedAt, description: "Operational Assessment updated", actor: assessment.updatedByName }]
          : []),
      ]
    : [];
  const workOrderEntries: TimelineEntry[] = workOrders.flatMap((wo) => [
    { key: `wo-${wo.id}-created`, kind: "work-order" as const, timestamp: wo.created_at, description: `Work order #${wo.id} created`, actor: null },
    ...(wo.completed_at ? [{ key: `wo-${wo.id}-completed`, kind: "work-order" as const, timestamp: wo.completed_at, description: `Work order #${wo.id} completed`, actor: null }] : []),
    ...(wo.cancelled_at ? [{ key: `wo-${wo.id}-cancelled`, kind: "work-order" as const, timestamp: wo.cancelled_at, description: `Work order #${wo.id} cancelled`, actor: wo.cancelled_by_name }] : []),
  ]);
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
    ...assessmentEntries,
    ...workOrderEntries,
  ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  return (
    <ActivityTimeline
      entries={entries.map((entry) => {
        const mark = TIMELINE_MARK[entry.kind];
        return { ...entry, label: mark.label, icon: mark.icon, ink: mark.ink };
      })}
    />
  );
}
