// Query functions (parseTicketQuery, getTicketsForAdmin, getTicketDetail,
// getTicketPriorityContext) were ported to api/src/admin/tickets.service.ts
// (NestJS) — see PLAN blueprint Phase 4/8. This file now only carries the
// row/response shapes that client components still `import type` (they're
// erased at compile time, so keeping them here costs nothing and avoids
// updating every import site to a new path).
import type { PriorityBreakdown } from "@/lib/utils/scoring";
import type { SeverityScreeningStatus } from "./admin-focal-intake";

export interface AdminTicketRow {
  id: number;
  category: string;
  title: string | null;
  barangay_id: number;
  barangay_name: string;
  member_count: number;
  // Operational Priority (1-100). The Hazard Urgency fields were removed from
  // the queue response in manuscript revision Phase 1, step 4.
  priority_index: number | null;
  assigned_office: string;
  status: string;
  created_at: string;
  disputed_at: string | null;
  // Old combined drainage ticket awaiting category correction (migration
  // 0035, handoff Decision 13).
  category_review_required: boolean;
  // Manuscript revision Phase 4, step 4b: advisory DENR-MGB Hazard
  // Information, one line in the source's terms (never a score).
  hazard_applicability: HazardApplicability;
  hazard_summary: string;
}

export interface PaginatedTickets {
  tickets: AdminTicketRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Counts behind the queue's built-in view tabs, returned alongside the list
// by GET /admin/tickets. Office-scoped to the caller: an MEO officer always
// receives mdrrmo: 0, and the strip hides that tab rather than showing a
// permanent zero. Mirrors TicketViewCounts in api/src/admin/tickets.service.ts.
export interface TicketViewCounts {
  allActive: number;
  disputed: number;
  meo: number;
  mdrrmo: number;
}

// A personal saved filter preset (GET /admin/saved-views). `query` is the raw
// queue querystring; it is replayed through the same URL parsing the address
// bar uses, so a stale preset can never widen office scope.
export interface SavedView {
  id: number;
  name: string;
  query: string;
  position: number;
}

// Outcome of a bulk action. Bulk work loops the single-ticket endpoints, so
// partial success is normal — `skipped` always carries a per-ticket reason
// and must be surfaced to the admin, never discarded.
export interface BulkActionResult {
  ok: number[];
  skipped: { id: number; reason: string }[];
}

// Manuscript revision Phase 5, step 5c: the two Appendix H resolution
// outcomes, one required when a ticket is resolved.
export type ResolutionOutcome = "MUNICIPAL_ACTION_COMPLETED" | "EXTERNAL_REFERRAL";

export interface TicketDetail {
  id: number;
  category: string;
  barangay_id: number;
  barangay_name: string;
  barangay_geojson: string | null;
  status: string;
  assigned_office: string;
  // Appendix H (manuscript revision Phase 2, step 2b): the office automatic
  // Initial Routing first assigned, and the outcome recorded on resolution
  // (NULL while active, on a Rejected ticket, and on a legacy Resolved
  // ticket — see resolution_legacy).
  initial_assigned_office: string;
  resolution_outcome: ResolutionOutcome | null;
  // Manuscript revision Phase 5, step 5c: when and by whom it was resolved
  // (NULL while active, on a legacy Resolved ticket and after a return to
  // Under Review); resolution_legacy = resolved before outcomes were
  // recorded, shown as "Not recorded (legacy)".
  resolved_at: string | null;
  resolved_by_name: string | null;
  resolution_legacy: boolean;
  // Whether the Disputed badge applies to the current resolution (the
  // dispute is at or after resolved_at, or there is no resolved_at).
  disputed_current: boolean;
  member_count: number;
  lat: number;
  lng: number;
  // Operational Priority only since manuscript revision Phase 1, step 5 —
  // the Hazard Urgency fields are no longer in the API response.
  priority_index: number | null;
  resolution_image_url: string | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
  disputed_at: string | null;
  dispute_reason: string | null;
  // Set by migration 0035 on old combined drainage tickets (handoff
  // Decision 13); cleared by the Phase 3 category correction.
  category_review_required: boolean;
  // Pure function of category, computed server-side at read time — never
  // stored. False means this category is a referral/coordination concern.
  direct_responsibility: boolean;
  // Manuscript revision Phase 3, step 3d: set when staff merged this ticket
  // into another; the ticket is then read-only history.
  merged_into_ticket_id: number | null;
}

// Who merged a merged-away ticket into which ticket, when and why (from the
// ticket_merged audit event; manuscript revision Phase 3, step 3d).
export interface TicketMergedInto {
  ticketId: number;
  mergedAt: string | null;
  mergedByName: string | null;
  reason: string | null;
}

// Every reporter's answer on a resolved ticket (Appendix H
// RESOLUTION_FEEDBACK; manuscript revision Phase 3, step 3g), counted, with
// type, reason and time only — no reporter identity, as Ticket Detail shows
// none.
export interface TicketCitizenFeedbackResponse {
  feedback_type: "CONFIRMED" | "DISPUTED";
  reason: string | null;
  created_at: string;
}

export interface TicketCitizenFeedback {
  confirmed: number;
  disputed: number;
  responses: TicketCitizenFeedbackResponse[];
}

// The third decision-support layer (Batch 3) — human-entered, never a
// score/level/band. Mirrors api/src/admin/operational-assessment.service.ts's
// OperationalAssessmentRow (already camelCase from that service's own
// mapping, unlike the raw snake_case ticket/report rows below).
export interface OperationalAssessment {
  id: number;
  ticketId: number;
  assessedByAdminId: number;
  assessedByName: string | null;
  assessedConditions: string;
  safetyImplications: string;
  operationalConstraints: string[];
  recommendedAction: string;
  interimMitigation: string;
  defermentOrReferralReason: string | null;
  remarks: string | null;
  createdAt: string;
  updatedByAdminId: number | null;
  updatedByName: string | null;
  updatedAt: string;
  // Manuscript revision Phase 5, step 5b.
  actualAction: string | null;
  supportingEvidenceUrl: string | null;
  operationalConstraintNotes: Record<string, string>;
}

// One photo of a report, with its own evidence (staff-only).
export interface StaffReportAttachment {
  // Null on a report read through the fallback (no attachment row yet).
  id: number | null;
  position: number;
  image_url: string;
  exif_captured_at: string | null;
  exif_data: Record<string, unknown> | null;
  // Pin to this photo's GPS, or null when the photo has no usable GPS.
  location_mismatch_m: number | null;
  flags: string[];
}

export interface TicketReport {
  id: number;
  // Appendix H tracking reference (PRC-YYYY-NNNNNN), the one the citizen sees.
  tracking_reference: string;
  title: string;
  description: string | null;
  citizen_severity: string;
  image_url: string;
  exif_captured_at: string | null;
  exif_data: Record<string, unknown> | null;
  // Deprecated alias of max_location_mismatch_m for one release; not read by the UI.
  location_mismatch_m: number | null;
  // The largest photo distance from the pin, never the main photo's own.
  max_location_mismatch_m: number | null;
  attachments: StaffReportAttachment[];
  created_at: string;
  flags: string[] | null;
  moderation_status: string | null;
  // The citizen's originals (manuscript revision Phase 3, step 3e): what
  // they picked and where they pinned it, never changed by a staff
  // correction; pin_distance_m is the pin's distance from the ticket's
  // current location.
  submitted_category: string;
  pin_lat: number;
  pin_lng: number;
  pin_distance_m: number;
  // Focal's severity screening (manuscript revision Phase 3, step 3f),
  // read-only on Ticket Detail; never in any citizen type.
  severity_screening_status: SeverityScreeningStatus;
  severity_screening_remarks: string | null;
}

export interface TicketStatusHistoryRow {
  status: string;
  admin_name: string | null;
  changed_at: string;
  // Staff-only (manuscript revision Phase 5, step 5c). NULL on rows written
  // before migration 0046 and on ordinary ladder steps.
  from_status: string | null;
  // The reason on a return to Under Review.
  reason: string | null;
  // The resolution as recorded, on a Resolved row.
  resolution_outcome: ResolutionOutcome | null;
  resolution_notes: string | null;
  // On a return row: the ticket's latest referral at that moment.
  latest_referral_agency: string | null;
  latest_referral_at: string | null;
}

// Whether the signed-in admin may return this ticket to Under Review now
// (manuscript revision Phase 5, step 5c): the endpoint's own rule.
export interface TicketReturnToReviewState {
  available: boolean;
}

// Fetched by GET /admin/tickets/:id but unused by the frontend until now —
// see api/src/admin/tickets.service.ts's getTicketDetail.
export interface TicketReassignmentRow {
  from_office: string;
  to_office: string;
  admin_name: string | null;
  reassigned_at: string;
  // The routing reason: required since manuscript revision Phase 5, step
  // 5a; null for an older reassignment recorded without one.
  reason: string | null;
}

// Whether the signed-in admin may Reassign or Refer the ticket now
// (manuscript revision Phase 5, step 5a): null when allowed, else the API's
// own refusal message. Mirrors api/src/admin/tickets.service.ts.
export interface TicketRoutingState {
  blockedReason: string | null;
}

// A staff category or location correction on the Ticket Detail timeline
// (manuscript revision Phase 3, step 3e), from its audit event: old and new
// value, reason, who and when.
export interface TicketCorrectionRow {
  field: "category" | "location";
  old_value: string;
  new_value: string;
  reason: string | null;
  admin_name: string;
  corrected_at: string;
}

// Historical record only — a referral being recorded does not mean it is
// still unresolved. Never render this as a live "pending" badge; render it
// as a dated history entry ("Referral recorded — ...").
export interface TicketReferralRow {
  agency: string;
  // The referral's reason (required since manuscript revision Phase 5, step
  // 5a); an older referral's optional note.
  note: string | null;
  admin_name: string;
  referred_at: string;
}

// The ticket's severity: the median of its member reports' severities
// (manuscript pp. 73–74; manuscript revision Phase 4, step 4a). factor is
// the exact Severity Factor Operational Priority uses; label is derived from
// it (nearest level, ties round up). Mirrors api/src/common/utils/severity.ts.
export interface TicketSeverity {
  factor: number;
  label: "Low" | "Medium" | "High" | "Critical";
  memberCount: number;
}

export interface TicketPriorityContext {
  breakdown: PriorityBreakdown;
}

// DENR-MGB Hazard Information (manuscript pp. 71–72, Appendix H
// HAZARD_INFORMATION; manuscript revision Phase 4, step 4b), staff only.
// Advisory: the source's own susceptibility code and wording, never a score.
// Mirrors api/src/domain/hazard-information.service.ts.
export type HazardContextType = "FLOOD" | "RAIN_INDUCED_LANDSLIDE";
export type HazardLookupStatus = "CLASSIFIED" | "NO_CLASSIFICATION" | "TEMPORARILY_UNAVAILABLE";
export type HazardApplicability = "applicable" | "not_applicable" | "no_automated_classification";

export interface HazardInformationRow {
  id: number;
  hazard_context_type: HazardContextType;
  lookup_status: HazardLookupStatus;
  susceptibility_code: string | null;
  susceptibility_label: string | null;
  failure_reason: string | null;
  looked_up_at: string;
  superseded_at: string | null;
}

export interface HazardInformationView {
  applicability: HazardApplicability;
  contextType: HazardContextType | null;
  layerName: string | null;
  sourceName: string | null;
  // Null = not yet checked (for the ticket's present category and location).
  current: HazardInformationRow | null;
  history: HazardInformationRow[];
}

// Per-ticket rainfall context (manuscript p. 72, Appendix H
// RAINFALL_CONTEXT; manuscript revision Phase 4, step 4c), staff only.
// Advisory current rainfall, never a score. Mirrors
// api/src/domain/rainfall-context.service.ts.
export type RainfallContextStatus = "CURRENT" | "STALE" | "UNAVAILABLE";
export type RainfallApplicability = "applicable" | "not_applicable" | "closed_historical";

export interface RainfallContextRow {
  id: number;
  status: RainfallContextStatus;
  // 0 is a real reading ("0 mm"); null only for UNAVAILABLE. Compare with
  // null, never by truthiness.
  rainfall_mm: number | null;
  source_provider: string;
  observation_at: string | null;
  fetched_at: string;
  failure_reason: string | null;
  superseded_at: string | null;
}

export interface RainfallContextView {
  applicability: RainfallApplicability;
  // "Rainfall (last hour)".
  valueLabel: string;
  // Null = not yet fetched (for the ticket's present location).
  current: RainfallContextRow | null;
  history: RainfallContextRow[];
}

// Formerly defined in app/api/admin/tickets/geo/route.ts (deleted Phase 9)
// — GET /admin/tickets/geo's response shape, consumed by the client-side
// map components that poll it directly.
export interface AdminTicketGeoRow {
  id: number;
  category: string;
  status: string;
  assigned_office: string;
  barangay_name: string;
  // Operational Priority only since manuscript revision Phase 1, step 5.
  priority_index: number | null;
  lat: number;
  lng: number;
  title: string | null;
  image_url: string | null;
}
