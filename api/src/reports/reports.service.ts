import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PostgresError, type Sql, type TransactionSql } from 'postgres';
import { PG } from '../db/db.module';
import { BarangayService } from '../domain/barangay.service';
import { MediaService, type UploadedImage } from '../domain/media.service';
import { RateLimitService } from '../domain/ratelimit.service';
import { OperationalPriorityService } from '../domain/operational-priority.service';
import { HazardInformationService } from '../domain/hazard-information.service';
import { officeForCategory } from '../common/utils/office';
import { haversineMeters } from '../common/utils/distance';
import type { ALL_CATEGORIES, ReportInput } from '../contracts/schemas';
import { TICKET_DISPUTE_REASON_MAX_LENGTH } from '../contracts/schemas';
import type { CitizenSession } from '../auth/session.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  bestEffortNotifications,
  notifyFeedbackReceived,
} from '../notifications/citizen-notices';
import { rejectionReasonFromMessage } from '../notifications/rejection-notice';
import type { ResolutionFeedbackType } from '../db/schema';
import { ACTIVE_STATUSES, ilikeContains, type MyReportsQuery } from './my-reports-query';
import {
  citizenOutcome,
  citizenReferralAgency,
  normalizeTrackingReference,
  type CitizenOutcome,
} from './citizen-report-view';

// Evidence-integrity flags (manuscript pp. 42–43, Appendix H REPORTS.flags;
// manuscript revision Phase 3, step 3b). Flags never block a submission.
// Photo GPS more than this many metres from the pin flags LOCATION_MISMATCH (manuscript pp. 42–43).
export const LOCATION_MISMATCH_THRESHOLD_M = 50;
// A capture time more than this many hours before submission flags STALE_EVIDENCE, for the categories below only (manuscript pp. 42–43).
export const STALE_EVIDENCE_HOURS = 24;
// The time-sensitive categories the stale check applies to (manuscript pp. 42–43; Lahar always, by group decision), plus their legacy names.
export const STALE_EVIDENCE_CATEGORIES: readonly (typeof ALL_CATEGORIES)[number][] =
  [
    'Localized Flooding',
    'Rain-Induced Slope Failure/Landslide',
    'Lahar or Volcanic Debris-Flow Threat',
    'Fallen Tree or Storm-Related Road Obstruction',
    // The same four under their LEGACY_CATEGORIES names.
    'Flooding',
    'Landslide / Slope Failure',
    'Lahar / Debris-Flow Threat',
    'Fallen Tree / Storm-Related Obstruction',
    'Fallen Tree',
  ];
// A study parameter chosen by the group, not a manuscript number (pp. 42–43 say only "implausible future capture time"): a capture time more than this many hours after submission flags TIMESTAMP_ANOMALY.
export const TIMESTAMP_ANOMALY_TOLERANCE_HOURS = 3;
const DUPLICATE_HAMMING_THRESHOLD = 10; // out of 64 bits; ponytail: tune if false-positive rate matters later

const HOUR_MS = 60 * 60 * 1000;

// The location and capture-time evidence checks for a new report, in the
// order they are stored. DUPLICATE_IMAGE and BOUNDARY_FALLBACK are added by
// submit() itself.
// - locationMismatchM: pin to photo GPS distance, or null when the photo has
//   no usable GPS (then there is no location flag at all).
// - capturedAt: the photo's usable capture time (MediaService.extractExif),
//   or null when it is missing or unusable: MISSING_METADATA, and no
//   staleness is inferred.
// - A capture time more than TIMESTAMP_ANOMALY_TOLERANCE_HOURS after
//   submission is TIMESTAMP_ANOMALY, and is not trusted for the stale check.
// - submittedCategory: the category the citizen picked
//   (reports.submitted_category).
export function evidenceCheckFlags(input: {
  locationMismatchM: number | null;
  capturedAt: Date | null;
  submittedAt: Date;
  submittedCategory: string;
}): string[] {
  const flags: string[] = [];
  if (
    input.locationMismatchM !== null &&
    input.locationMismatchM > LOCATION_MISMATCH_THRESHOLD_M
  ) {
    flags.push('LOCATION_MISMATCH');
  }
  if (input.capturedAt === null) {
    flags.push('MISSING_METADATA');
  } else {
    const ageMs = input.submittedAt.getTime() - input.capturedAt.getTime();
    if (-ageMs > TIMESTAMP_ANOMALY_TOLERANCE_HOURS * HOUR_MS) {
      flags.push('TIMESTAMP_ANOMALY');
    } else if (
      ageMs > STALE_EVIDENCE_HOURS * HOUR_MS &&
      (STALE_EVIDENCE_CATEGORIES as readonly string[]).includes(
        input.submittedCategory,
      )
    ) {
      flags.push('STALE_EVIDENCE');
    }
  }
  return flags;
}

// Deliberately count-agnostic — the actual barangay count is config-driven
// (MUNICIPALITY.barangayCount) and has changed before (GADM's 33 -> PSGC's
// 29); a hardcoded number here just drifts again next time the boundary
// dataset changes.
export const OUTSIDE_MUNICIPALITY_MESSAGE =
  "This location falls outside the Municipality of Porac. Reports can only be filed within the municipality's supported barangay boundaries.";

export function deriveReportEvidence<
  T extends { flags: string[]; locationMismatchM: number | null },
>(attachments: readonly T[], reportOnlyFlags: string[]) {
  const distances = attachments.flatMap((a) => a.locationMismatchM ?? []);
  return {
    primary: attachments[0],
    flags: [
      ...new Set([...reportOnlyFlags, ...attachments.flatMap((a) => a.flags)]),
    ],
    locationMismatchM: distances.length ? Math.max(...distances) : null,
  };
}

export interface SubmitReportResult {
  reportId: number;
  // Appendix H tracking reference (PRC-YYYY-NNNNNN), generated by the
  // reports insert trigger (migration 0036) and read back via RETURNING.
  trackingReference: string;
  ticketId: number;
  barangay: string;
  // elevationM left the response in manuscript revision Phase 1, step 6c;
  // since step 7a the elevation is no longer looked up or stored either.
  assignedOffice: 'MEO' | 'MDRRMO';
  needsReview: boolean;
}

export function citizenSubmitResponse(input: {
  reportId: number;
  trackingReference: string;
  ticketId: number;
  barangay: string;
  assignedOffice: 'MEO' | 'MDRRMO';
  flags: readonly string[];
}): SubmitReportResult {
  return {
    reportId: input.reportId,
    trackingReference: input.trackingReference,
    ticketId: input.ticketId,
    barangay: input.barangay,
    assignedOffice: input.assignedOffice,
    needsReview: input.flags.length > 0,
  };
}

export interface MyReportsPage {
  total: number;
  page: number;
  pageSize: number;
  // Report count per ticket status across all of the citizen's reports (unfiltered).
  counts: Record<string, number>;
  // reached_statuses: the statuses the ticket has entered (status_history), for the progress tracker.
  items: (MyReportRow & { reached_statuses: string[] })[];
}

export interface MyReportRow {
  id: number;
  ticket_id: number;
  tracking_reference: string;
  title: string;
  category: string;
  citizen_severity: string;
  image_url: string;
  photo_count: number;
  status: string;
  // No Hazard Urgency (urgency_band) since manuscript revision Phase 1, step
  // 6c — citizens are shown no system score.
  barangay_name: string;
  created_at: string;
  assigned_office: 'MEO' | 'MDRRMO';
  member_count: number;
  // Only the enum, never moderation_note/moderated_by — those carry
  // free-text admin reasoning that must stay internal (CLAUDE.md's
  // "Fraud/integrity flags" section).
  moderation_status: string | null;
  // True when this specific report joined an *already-existing* ticket
  // rather than creating one — i.e. this row's id isn't the earliest report
  // on its ticket. Reports have no "merged" column of their own; this is
  // the citizen-safe way to derive that fact without exposing ticket
  // internals.
  is_merged: boolean;
}

export interface MyReportDetail {
  id: number;
  ticket_id: number;
  tracking_reference: string;
  title: string;
  description: string | null;
  citizen_severity: string;
  image_url: string;
  attachments: { position: number; image_url: string }[];
  category: string;
  status: string;
  barangay_name: string;
  lat: number;
  lng: number;
  citizen_first_name: string;
  citizen_last_name: string;
  created_at: string;
  ticket_created_at: string;
  ticket_updated_at: string;
  assigned_office: 'MEO' | 'MDRRMO';
  member_count: number;
  moderation_status: string | null;
  moderated_at: string | null;
  resolution_notes: string | null;
  resolution_image_url: string | null;
  // When the ticket was last resolved (manuscript revision Phase 5, step
  // 5c); NULL on a legacy Resolved ticket, where the page falls back to
  // ticket_updated_at. The resolver and the return reason are never sent.
  resolved_at: string | null;
  // The resolution outcome in citizen terms (manuscript revision Phase 6,
  // step 6b; citizenOutcome in citizen-report-view.ts): null unless the
  // ticket is Resolved with a resolution record (resolved_at set). The raw
  // resolution_outcome code is never sent.
  outcome: CitizenOutcome | null;
  // This citizen's own resolution feedback on the report's ticket (Appendix
  // H RESOLUTION_FEEDBACK; manuscript revision Phase 3, step 3g), null until
  // they answer. Only ever their own row: other citizens' answers, and the
  // ticket-level dispute flag another citizen may have set, are never sent.
  my_feedback: CitizenResolutionFeedback | null;
  // Earliest eligible acknowledgment of the current ticket or the old ticket
  // from its latest recorded merge. Never earlier than this report's submission;
  // regroup/remove do not carry an acknowledgment to the destination ticket.
  // No staff identity or remarks are exposed to citizens.
  acknowledged_at: string | null;
  // True when this report joined an existing ticket (step 6b): a staff
  // merge moved it (a ticket_merged audit event on its ticket lists it in
  // movedReportIds), or — on a ticket with no such event, i.e. the legacy
  // automatic merge — it is not the ticket's earliest report. Only the
  // boolean and the time leave the API, never the event or its id list.
  is_merged: boolean;
  // When it joined: the merge event's time, or the report's own creation
  // time for a legacy automatic merge. Null when is_merged is false.
  merged_at: string | null;
  // The other reports on the same ticket (member_count - 1, never below
  // 0), for "Now tracked together with N other report(s)". Never their
  // references or reporters.
  other_reports_count: number;
  // Manuscript revision Phase 3, step 3e: the category the citizen picked
  // (category above is the ticket's current one, which staff may have
  // corrected), and the ticket's current location only when staff
  // corrected it (null otherwise, so another citizen's pin on a shared
  // ticket is never sent).
  submitted_category: string;
  corrected_lat: number | null;
  corrected_lng: number | null;
  // The rejection reason exactly as this citizen was already sent it: read
  // from their own ticket_rejected notification for this ticket, never from
  // the staff-only audit metadata. Null unless the ticket is Rejected and
  // that notice still exists (cleanup prunes read notifications after 30
  // days), in which case the page shows its generic copy.
  rejection_reason: string | null;
}

export interface CitizenResolutionFeedback {
  feedback_type: ResolutionFeedbackType;
  reason: string | null;
  created_at: string;
}

export interface ResolutionFeedbackResult {
  ticket_id: number;
  feedback: CitizenResolutionFeedback;
}

// How many merged_into_ticket_id links answerResolution follows to reach a
// survivor. A merge moves the reports, so a report normally already sits on
// its survivor; this only bounds the walk.
const MAX_MERGE_HOPS = 10;

// A citizen's view of one status_history row (manuscript revision Phase 6,
// step 6b): the status and when, nothing else — no staff name, no
// from_status, no return reason, no resolution snapshot. returned is true
// for a Resolved -> Under Review row (computed in SQL from from_status,
// which itself is never sent), shown as "Back under review".
export interface StatusHistoryStep {
  status: string;
  changed_at: string;
  returned: boolean;
}

// A referral of the citizen's ticket to an outside agency (step 6b): the
// agency in citizen terms (citizenReferralAgency) and the date. Never the
// staff reason, the staff member or the office codes.
export interface CitizenReferral {
  agency: string;
  referred_at: string;
}

export interface MyReportDetailResponse {
  report: MyReportDetail;
  history: StatusHistoryStep[];
  referrals: CitizenReferral[];
}

// The detail query's row: MyReportDetail before the outcome is mapped,
// with the raw outcome code it is mapped from (dropped before the response).
type MyReportDetailRow = Omit<MyReportDetail, 'outcome' | 'rejection_reason'> & {
  outcome_code: string | null;
};

// The public map's privacy-limited row (manuscript Appendix L, Citizen
// Web-GIS Map; Table 12; handoff Decision 8; manuscript revision Phase 6,
// step 6a). Another citizen's active report shows only its category,
// status, barangay, map pin and reported date — nothing else. Deliberately
// excluded: the ticket number and every tracking reference, the citizen's
// title, description and photo, the reporter, EXIF, integrity flags, any
// system score, the last-updated time and the assigned office (both dropped
// in 6a), staff names and notes, assessments, Work Orders, routing and
// audit records. lat/lng are rounded server-side (3 decimals, about 100 m),
// so exact coordinates never reach the browser.
//
// key is an opaque per-response position key ("p1", "p2", ...): it is the
// row's position in this one response, never derived from a database id,
// and the same ticket can get a different key in the next response.
// own_report_id is set only on the signed-in citizen's own tickets (it is
// their own report id, for the "View my report" link) and null otherwise.
export interface PublicTicketGeoRow {
  key: string;
  category: string;
  status: string;
  barangay_name: string;
  lat: number;
  lng: number;
  reported_at: string;
  own_report_id: number | null;
}

// What the public map query returns, before the position keys are added.
export type PublicTicketGeoDbRow = Omit<PublicTicketGeoRow, 'key'>;

// Adds the opaque position keys, in the order the rows arrive, and copies
// only the public fields by name — so a column added to the query later can
// never reach the browser through this response by accident.
export function withPublicMapPositionKeys(
  rows: readonly PublicTicketGeoDbRow[],
): PublicTicketGeoRow[] {
  return rows.map((row, index) => ({
    key: `p${index + 1}`,
    category: row.category,
    status: row.status,
    barangay_name: row.barangay_name,
    lat: row.lat,
    lng: row.lng,
    reported_at: row.reported_at,
    own_report_id: row.own_report_id,
  }));
}

@Injectable()
export class ReportsService {
  constructor(
    @Inject(PG) private readonly pg: Sql,
    private readonly barangay: BarangayService,
    private readonly media: MediaService,
    private readonly rateLimit: RateLimitService,
    private readonly operationalPriority: OperationalPriorityService,
    private readonly notifications: NotificationsService,
    private readonly hazardInformation: HazardInformationService,
  ) {}

  async submit(
    citizen: CitizenSession,
    ip: string,
    input: ReportInput,
    images: Buffer[],
  ): Promise<SubmitReportResult & { replayed: boolean }> {
    const sql = this.pg;
    const {
      title,
      description,
      category,
      citizenSeverity,
      lat,
      lng,
      clientSubmissionId,
    } = input;
    await Promise.all(
      images.map((buffer, i) => this.media.assertSupportedImage(buffer, i + 1)),
    );

    const replay = async (key: string) => {
      const [stored] = await sql<SubmitReportResult[]>`
        SELECT r.id AS "reportId", r.tracking_reference AS "trackingReference",
          t.id AS "ticketId", b.name AS barangay, t.assigned_office AS "assignedOffice",
          COALESCE(cardinality(r.flags),0) > 0 AS "needsReview"
        FROM reports r JOIN tickets t ON t.id=r.ticket_id
        JOIN barangays b ON b.id=t.barangay_id
        WHERE r.citizen_id=${citizen.citizenId} AND r.client_submission_id=${key}
      `;
      return stored && { ...stored, replayed: true as const };
    };
    if (clientSubmissionId) {
      const stored = await replay(clientSubmissionId);
      if (stored) return stored;
    }

    // Step 1: rate limit, before any expensive work.
    const rateLimitResult = await this.rateLimit.checkRateLimit(
      citizen.citizenId,
      ip,
      lat,
      lng,
    );
    if (!rateLimitResult.allowed) {
      throw new HttpException(
        rateLimitResult.reason ?? 'Rate limit exceeded',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Step 2: exact polygon containment — reject outright if outside every
    // configured barangay (PLAN.md §4.1/§12).
    const barangay = await this.barangay.findBarangayForPoint(lat, lng);
    if (!barangay) {
      throw new BadRequestException(OUTSIDE_MUNICIPALITY_MESSAGE);
    }

    // Step 3: office routing. The elevation lookup, elevation bounds and
    // live rain fetch that fed Hazard Urgency were removed in manuscript
    // revision Phase 1, step 7a — new reports and tickets leave the elevation
    // and Hazard Urgency columns NULL (the columns are dropped in Phase 8).
    const office = officeForCategory(category);

    const submittedAt = new Date();
    const evidence = await Promise.all(
      images.map(async (imageBuffer) => {
        const exif = await this.media.extractExif(imageBuffer);
        const phash = await this.media.computeDHash(imageBuffer);
        const locationMismatchM =
          exif.lat === null || exif.lng === null
            ? null
            : haversineMeters(lat, lng, exif.lat, exif.lng);
        const flags = evidenceCheckFlags({
          locationMismatchM,
          capturedAt: exif.capturedAt,
          submittedAt,
          submittedCategory: category,
        });
        const geom =
          exif.lat !== null && exif.lng !== null
            ? sql`ST_SetSRID(ST_MakePoint(${exif.lng}, ${exif.lat}), 4326)`
            : sql`NULL`;
        return {
          geom,
          capturedAt: exif.capturedAt?.toISOString() ?? null,
          data: JSON.stringify(exif.data),
          phash,
          locationMismatchM,
          flags,
        };
      }),
    );

    // Read the recent window once, before inserting any siblings.
    let recentPhashes: { id: number; image_phash: string }[] | undefined;
    for (const { phash, flags } of evidence) {
      if (phash !== null) {
        recentPhashes ??= await sql<{ id: number; image_phash: string }[]>`
          SELECT report_id AS id, image_phash FROM report_attachments
          WHERE image_phash IS NOT NULL AND created_at > now() - interval '30 days'
        `;
        const duplicateMatch = recentPhashes.find(
          (r) =>
            this.media.hammingDistanceHex(phash, r.image_phash) <=
            DUPLICATE_HAMMING_THRESHOLD,
        );
        if (duplicateMatch) flags.push(`DUPLICATE_IMAGE:${duplicateMatch.id}`);
      }
    }

    const prepared = await Promise.all(
      images.map((buffer, i) => this.media.prepareUpload(buffer, i + 1)),
    );
    const uploads = await Promise.allSettled(prepared.map((upload) => upload()));
    const saved = uploads.flatMap((upload) =>
      upload.status === 'fulfilled' ? [upload.value] : [],
    );
    if (saved.length !== images.length) {
      // MediaService already destroys failed IDs and retries late uploads.
      await this.media.destroyImages(saved.map((image) => image.publicId));
      throw new HttpException(
        "We couldn't save your photos. Your report was not submitted. Please try again.",
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const attachments = evidence.map((photo, i) => ({ ...photo, ...saved[i] }));
    const { primary, flags, locationMismatchM } = deriveReportEvidence(
      attachments,
      barangay.viaFallback
        ? [
            `BOUNDARY_FALLBACK:${barangay.name}:${Math.round(barangay.fallbackDistanceM ?? 0)}`,
          ]
        : [],
    );
    const imageUrl = primary.url;

    // Step 7: tickets.geom / reports.geom / reports.pin_geom are NOT NULL,
    // so this goes through the raw PG client instead of Drizzle.
    const result = await sql
      .begin(async (tx) => {
        await tx`SET LOCAL statement_timeout = '5s'`;
        // Manuscript revision Phase 1, step 3: every report creates its own
        // report and ticket. Automatic grouping (the 7-day / tiered-radius
        // merge into an existing active ticket, its centroid recompute and
        // the report_merged notification) was removed — handoff Decision 1:
        // only authorized staff confirm a merge, which returns as a
        // human-confirmed action in Phase 3. The per-(category, barangay)
        // advisory lock existed only to serialize that merge lookup, so it
        // went with it.
        //
        // Appendix H (manuscript revision Phase 2, step 2b): submitted_category
        // and the ticket's initial_assigned_office are written explicitly
        // here; tracking_reference is not — the reports insert trigger
        // (migration 0036) is its only generator, so seeds and tests get the
        // same format. The triggers also fill the other two if left NULL.
        const insertReport = (ticketId: number) => tx<
          { id: number; tracking_reference: string }[]
        >`
        INSERT INTO reports (
          ticket_id, citizen_id, title, description, citizen_severity, image_url, submitted_category,
          geom, pin_geom, exif_geom, exif_captured_at, exif_data, image_phash, location_mismatch_m, flags, client_submission_id
        )
        VALUES (
          ${ticketId}, ${citizen.citizenId}, ${title}, ${description ?? null}, ${citizenSeverity}, ${imageUrl}, ${category},
          ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326),
          ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326),
          ${primary.geom}, ${primary.capturedAt}, ${primary.data}::jsonb, ${primary.phash},
          ${locationMismatchM}, ${flags}, ${clientSubmissionId ?? null}
        )
        RETURNING id, tracking_reference
      `;

        await this.rateLimit.recordRateLimitEvent(
          tx,
          citizen.citizenId,
          ip,
          lat,
          lng,
        );

        const [ticket] = await tx<{ id: number }[]>`
        INSERT INTO tickets (
          category, barangay_id, member_count, assigned_office, initial_assigned_office, geom
        )
        VALUES (
          ${category}, ${barangay.id}, 1, ${office}, ${office},
          ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)
        )
        RETURNING id
      `;

        const [report] = await insertReport(ticket.id);
        for (const [i, photo] of attachments.entries()) {
          await tx`
          INSERT INTO report_attachments (
            report_id, position, image_url, storage_public_id, exif_geom, exif_captured_at,
            exif_data, image_phash, location_mismatch_m, flags
          ) VALUES (
            ${report.id}, ${i + 1}, ${photo.url}, ${photo.publicId}, ${photo.geom}, ${photo.capturedAt},
            ${photo.data}::jsonb, ${photo.phash}, ${photo.locationMismatchM}, ${photo.flags}
          )
        `;
        }

        // New notifications name the report by its Appendix H tracking
        // reference (Phase 2, step 2b follow-up); ones already stored keep the
        // "Report #<id>" text they were written with.
        await this.notifications.createInTx(tx, {
          recipientType: 'citizen',
          recipientId: citizen.citizenId,
          type: 'report_received',
          title: 'Report received',
          message: `Your report has been received and routed for municipal review. Tracking reference: ${report.tracking_reference}.`,
          href: `/dashboard/reports/${report.id}`,
          entityType: 'ticket',
          entityId: ticket.id,
        });

        await this.notifications.createInTx(tx, {
          recipientType: 'admin',
          recipientOffice: office,
          type: 'new_citizen_report',
          title: 'New citizen report',
          message: `${category} report in ${barangay.name} - Ticket #${ticket.id}, Report ${report.tracking_reference}.`,
          href: `/admin/tickets/${ticket.id}`,
          entityType: 'ticket',
          entityId: ticket.id,
        });

        await this.notifyFocalIntake(tx, {
          office,
          category,
          barangayName: barangay.name,
          ticketId: ticket.id,
          reportId: report.id,
          trackingReference: report.tracking_reference,
        });

        return {
          ticketId: ticket.id,
          reportId: report.id,
          trackingReference: report.tracking_reference,
        };
      })
      .catch(async (error: unknown) => {
        if (
          clientSubmissionId &&
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === '23505' &&
          'constraint_name' in error &&
          error.constraint_name === 'reports_citizen_submission_unique'
        ) {
          await this.media.destroyImages(saved.map((image) => image.publicId));
          const stored = await replay(clientSubmissionId);
          if (stored) return stored;
        } else {
          await Promise.all(
            saved.map((image) => this.cleanupFailedReportUpload(image, error)),
          );
        }
        throw error;
      });
    if ('replayed' in result) return result;

    // Step 8: post-commit, not part of the transaction — a slow recompute
    // here must never hold the submission transaction's row locks open.
    // (The Hazard Urgency recompute that also ran here was removed in
    // manuscript revision Phase 1, step 7a.)
    //
    // The DENR-MGB Hazard Information lookup (manuscript revision Phase 4,
    // step 4b) is fired and not awaited: a slow or failed source never
    // delays or fails the submission. Applicable categories only.
    this.hazardInformation.triggerForNewTicket(result.ticketId, category);
    await this.operationalPriority.recalculateActiveTickets();

    return {
      replayed: false,
      ...citizenSubmitResponse({
        reportId: result.reportId,
        trackingReference: result.trackingReference,
        ticketId: result.ticketId,
        barangay: barangay.name,
        assignedOffice: office,
        flags,
      }),
    };
  }

  private cleanupFailedReportUpload(
    image: UploadedImage,
    error: unknown,
  ): Promise<void> {
    if (
      !(error instanceof PostgresError) &&
      typeof error === 'object' &&
      error !== null &&
      typeof (error as { code?: unknown }).code === 'string'
    ) {
      this.media.logUploadOrphanCandidate(image.publicId);
      return Promise.resolve();
    }
    return this.media.destroyImageUnlessReferenced(image.publicId, async () => {
      const [row] = await this.pg<{ referenced: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM reports WHERE image_url = ${image.url}
          UNION ALL SELECT 1 FROM report_attachments WHERE storage_public_id = ${image.publicId}
        ) AS referenced
      `;
      return row?.referenced ?? true;
    });
  }

  // Central Monitoring / Focal Personnel has municipality-wide intake
  // visibility across both offices — a direct per-recipient notification
  // (recipientId), never recipientOffice='MDRRMO', since that would mix
  // Focal-intake notifications with MDRRMO's own operational office
  // traffic (see NotificationsService.scopeFilter's role-aware office
  // matching). Called from both the new-ticket and merge branches of
  // submit(): each new report enters intake and may need severity screening
  // even when its ticket is already acknowledged.
  private async notifyFocalIntake(
    tx: TransactionSql,
    params: {
      office: 'MEO' | 'MDRRMO';
      category: string;
      barangayName: string;
      ticketId: number;
      reportId: number;
      trackingReference: string;
    },
  ): Promise<void> {
    const focalAdmins = await tx<{ id: number }[]>`
      SELECT id FROM admins
      WHERE account_type = 'PERSONNEL' AND is_focal = true AND is_active = true
    `;
    for (const admin of focalAdmins) {
      await this.notifications.createInTx(tx, {
        recipientType: 'admin',
        recipientId: admin.id,
        type: 'new_intake_report',
        title: 'New incoming report',
        message: `${params.category} report in ${params.barangayName}, routed to ${params.office} — Ticket #${params.ticketId}, Report ${params.trackingReference}.`,
        // The Focal intake detail page; /admin/intake/* is the API path.
        href: `/admin/focal/intake/${params.reportId}`,
        entityType: 'report',
        entityId: params.reportId,
      });
    }
  }

  async getMyReports(citizenId: number): Promise<MyReportRow[]> {
    return this.pg<MyReportRow[]>`
      SELECT
        r.id, r.ticket_id, r.tracking_reference, r.title, t.category, r.citizen_severity, r.image_url,
        GREATEST(1, (SELECT count(*)::int FROM report_attachments a WHERE a.report_id = r.id)) AS photo_count,
        t.status, b.name AS barangay_name, r.created_at,
        t.assigned_office, t.member_count, r.moderation_status,
        r.id != (SELECT MIN(id) FROM reports WHERE ticket_id = r.ticket_id) AS is_merged
      FROM reports r
      JOIN tickets t ON t.id = r.ticket_id
      JOIN barangays b ON b.id = t.barangay_id
      WHERE r.citizen_id = ${citizenId}
      ORDER BY r.created_at DESC
    `;
  }

  // UI Phase 2C: one page of the citizen's own reports, searched (title or tracking reference),
  // filtered and sorted in SQL before LIMIT/OFFSET. `counts` covers all of the citizen's reports
  // (unfiltered) so the summary stays accurate on every page; `total` is the filtered count.
  // Ties on created_at break by id, so pages never repeat or skip a report. One statement keeps
  // total, counts and items on the same snapshot.
  async getMyReportsPage(citizenId: number, query: MyReportsQuery): Promise<MyReportsPage> {
    const sql = this.pg;
    const search = query.q
      ? sql`AND (title ILIKE ${ilikeContains(query.q)} OR tracking_reference ILIKE ${ilikeContains(query.q)})`
      : sql``;
    const status =
      query.status === 'all' ? sql``
      : query.status === 'active' ? sql`AND status IN ${sql([...ACTIVE_STATUSES])}`
      : sql`AND status = ${query.status}`;
    const order = query.sort === 'oldest' ? sql`created_at ASC, id ASC` : sql`created_at DESC, id DESC`;
    const [row] = await sql<{ total: number; counts: Record<string, number>; items: MyReportsPage['items'] }[]>`
      WITH mine AS (
        SELECT
          r.id, r.ticket_id, r.tracking_reference, r.title, t.category, r.citizen_severity, r.image_url,
          GREATEST(1, (SELECT count(*)::int FROM report_attachments a WHERE a.report_id = r.id)) AS photo_count,
          t.status, b.name AS barangay_name, r.created_at,
          t.assigned_office, t.member_count, r.moderation_status
        FROM reports r
        JOIN tickets t ON t.id = r.ticket_id
        JOIN barangays b ON b.id = t.barangay_id
        WHERE r.citizen_id = ${citizenId}
      ),
      filtered AS (
        SELECT * FROM mine WHERE TRUE ${search} ${status}
      ),
      paged AS (
        SELECT f.*, f.id != (SELECT MIN(id) FROM reports WHERE ticket_id = f.ticket_id) AS is_merged,
          -- The workflow statuses this ticket has actually entered, for the card progress tracker.
          -- The status name only; no other status_history column leaves SQL.
          ARRAY(SELECT DISTINCT sh.status FROM status_history sh WHERE sh.ticket_id = f.ticket_id) AS reached_statuses
        FROM filtered f
        ORDER BY ${order}
        LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}
      )
      SELECT
        (SELECT count(*)::int FROM filtered) AS total,
        COALESCE((SELECT jsonb_object_agg(status, n) FROM (SELECT status, count(*)::int AS n FROM mine GROUP BY status) s), '{}'::jsonb) AS counts,
        COALESCE((SELECT jsonb_agg(p ORDER BY ${order}) FROM paged p), '[]'::jsonb) AS items
    `;
    return { total: row.total, page: query.page, pageSize: query.pageSize, counts: row.counts, items: row.items };
  }

  // `AND r.citizen_id = ${citizenId}` is the authorization check. A
  // wrong-owner request and a nonexistent report ID both return null, so
  // callers do not leak ownership.
  async getMyReportDetail(
    citizenId: number,
    reportId: number,
  ): Promise<MyReportDetailResponse | null> {
    const sql = this.pg;
    // Manuscript revision Phase 6, step 6b:
    // - outcome_code is read only to be mapped (citizenOutcome) and dropped.
    // - the merge: me is the latest ticket_merged event on this ticket that
    //   moved this report; te says whether the ticket has any such event at
    //   all (if not, the legacy automatic-merge rule applies). Only a boolean,
    //   a time and the old ticket id (for its acknowledgment) are read.
    // - the acknowledgment: see MyReportDetail.acknowledged_at.
    const [row] = await sql<MyReportDetailRow[]>`
      SELECT
        r.id, r.ticket_id, r.tracking_reference, r.title, r.description, r.citizen_severity, r.image_url,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object('position', a.position, 'image_url', a.image_url)
            ORDER BY a.position) FROM report_attachments a WHERE a.report_id = r.id
        ), jsonb_build_array(jsonb_build_object('position', 1, 'image_url', r.image_url))) AS attachments,
        t.category, t.status, b.name AS barangay_name,
        ST_Y(r.pin_geom) AS lat, ST_X(r.pin_geom) AS lng,
        c.first_name AS citizen_first_name, c.last_name AS citizen_last_name,
        r.created_at, t.created_at AS ticket_created_at, t.updated_at AS ticket_updated_at,
        t.assigned_office, t.member_count, GREATEST(t.member_count - 1, 0)::int AS other_reports_count,
        r.moderation_status, r.moderated_at, t.resolution_notes,
        t.resolution_image_url, t.resolved_at, t.resolution_outcome AS outcome_code,
        CASE WHEN rf.id IS NOT NULL THEN json_build_object(
          'feedback_type', rf.feedback_type, 'reason', rf.reason, 'created_at', rf.created_at
        ) END AS my_feedback,
        LEAST(
          CASE WHEN ta.acknowledged_at >= r.created_at THEN ta.acknowledged_at END,
          CASE WHEN oa.acknowledged_at >= r.created_at THEN oa.acknowledged_at END
        ) AS acknowledged_at,
        CASE
          WHEN te.has_event THEN me.merged_at IS NOT NULL
          ELSE r.id != (SELECT MIN(id) FROM reports WHERE ticket_id = r.ticket_id)
        END AS is_merged,
        CASE
          WHEN te.has_event THEN me.merged_at
          WHEN r.id != (SELECT MIN(id) FROM reports WHERE ticket_id = r.ticket_id) THEN r.created_at
        END AS merged_at,
        r.submitted_category,
        CASE WHEN lc.corrected THEN ST_Y(t.geom) END AS corrected_lat,
        CASE WHEN lc.corrected THEN ST_X(t.geom) END AS corrected_lng
      FROM reports r
      JOIN tickets t ON t.id = r.ticket_id
      JOIN barangays b ON b.id = t.barangay_id
      JOIN citizens c ON c.id = r.citizen_id
      LEFT JOIN resolution_feedback rf ON rf.ticket_id = r.ticket_id AND rf.citizen_id = r.citizen_id
      LEFT JOIN LATERAL (
        SELECT true AS corrected FROM admin_audit_events e
        WHERE e.target_type = 'ticket' AND e.target_id = t.id
          AND e.action_type = 'ticket_location_corrected'
        LIMIT 1
      ) lc ON true
      LEFT JOIN LATERAL (
        SELECT true AS has_event FROM admin_audit_events e
        WHERE e.target_type = 'ticket' AND e.target_id = r.ticket_id
          AND e.action_type = 'ticket_merged'
        LIMIT 1
      ) te ON true
      LEFT JOIN LATERAL (
        SELECT e.created_at AS merged_at,
          (e.metadata->>'mergedTicketId')::int AS from_ticket_id
        FROM admin_audit_events e
        WHERE e.target_type = 'ticket' AND e.target_id = r.ticket_id
          AND e.action_type = 'ticket_merged'
          AND e.metadata->'movedReportIds' @> to_jsonb(r.id)
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT 1
      ) me ON true
      LEFT JOIN acknowledgments ta ON ta.ticket_id = r.ticket_id
      LEFT JOIN acknowledgments oa ON oa.ticket_id = me.from_ticket_id
      WHERE r.id = ${reportId} AND r.citizen_id = ${citizenId}
    `;

    if (!row) return null;

    const { outcome_code, ...rest } = row;
    const report: MyReportDetail = {
      ...rest,
      outcome: citizenOutcome({
        status: row.status,
        resolvedAt: row.resolved_at,
        outcomeCode: outcome_code,
      }),
      rejection_reason: null,
    };

    // Named columns, never *: status_history's admin_name, from_status,
    // reason (the staff-only return reason) and resolution snapshot are not
    // for citizens (manuscript revision Phase 5, step 5c; Phase 6, step 6b).
    // returned is computed here, so from_status itself never leaves SQL.
    const history = await sql<StatusHistoryStep[]>`
      SELECT status, changed_at, COALESCE(from_status = 'Resolved' AND status = 'Under Review', false) AS returned
      FROM status_history WHERE ticket_id = ${report.ticket_id} ORDER BY changed_at, id
    `;

    // The ticket's referrals, oldest first: the target only to map it
    // (citizenReferralAgency), and the date. Never the reason, the staff
    // member or the offices.
    const referralRows = await sql<
      { referral_target: string | null; created_at: string }[]
    >`
      SELECT referral_target, created_at FROM routing_actions
      WHERE ticket_id = ${report.ticket_id} AND action_type = 'REFER'
      ORDER BY created_at, id
    `;
    const referrals: CitizenReferral[] = referralRows.map((r) => ({
      agency: citizenReferralAgency(r.referral_target),
      referred_at: r.created_at,
    }));

    // The rejection reason this citizen was sent (rejectedNotice), from
    // their own notification about this ticket only: recipient, type and
    // entity all pinned, so no other citizen's notice, other ticket's notice
    // or staff text can be read. Rejected is terminal, so the latest is it.
    if (report.status === 'Rejected') {
      const [notice] = await sql<{ message: string }[]>`
        SELECT message FROM notifications
        WHERE recipient_type = 'citizen' AND recipient_id = ${citizenId}
          AND type = 'ticket_rejected' AND entity_type = 'ticket' AND entity_id = ${report.ticket_id}
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      `;
      report.rejection_reason = notice ? rejectionReasonFromMessage(notice.message) : null;
    }

    return { report, history, referrals };
  }

  // Owner-only tracking-reference lookup (manuscript revision Phase 6, step
  // 6b): the citizen's own report id for a PRC reference, or null. A
  // malformed reference, a reference that does not exist and another
  // citizen's reference are all null — the same 404 to the caller — and the
  // last two run the same single query, so ownership is never revealed.
  async findMyReportIdByReference(
    citizenId: number,
    reference: unknown,
  ): Promise<{ id: number } | null> {
    const ref = normalizeTrackingReference(reference);
    if (ref === null) return null;
    const [row] = await this.pg<{ id: number }[]>`
      SELECT r.id FROM reports r
      WHERE r.tracking_reference = ${ref} AND r.citizen_id = ${citizenId}
    `;
    return row ? { id: row.id } : null;
  }

  // Citizen resolution feedback (Appendix H RESOLUTION_FEEDBACK; manuscript
  // revision Phase 3, step 3g). Both routes keep their report-id URLs:
  // reports.mine ownership is checked on the report (the same one-clause
  // pattern as getMyReportDetail above), then the answer is given for the
  // report's ticket. Each citizen answers once per ticket; one citizen's
  // answer never blocks another's.
  async disputeReport(
    citizenId: number,
    reportId: number,
    reason: string,
  ): Promise<ResolutionFeedbackResult> {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      throw new BadRequestException('A short reason is required.');
    }
    if (trimmedReason.length > TICKET_DISPUTE_REASON_MAX_LENGTH) {
      throw new BadRequestException(
        `Reason must be ${TICKET_DISPUTE_REASON_MAX_LENGTH} characters or fewer.`,
      );
    }
    const ticketId = await this.ticketOfMyReport(citizenId, reportId);
    return this.answerResolution(
      citizenId,
      ticketId,
      'DISPUTED',
      trimmedReason,
    );
  }

  async confirmResolution(
    citizenId: number,
    reportId: number,
  ): Promise<ResolutionFeedbackResult> {
    const ticketId = await this.ticketOfMyReport(citizenId, reportId);
    return this.answerResolution(citizenId, ticketId, 'CONFIRMED', null);
  }

  // A wrong-owner request and a nonexistent report ID are both a 404, so
  // ownership is not leaked.
  async ticketOfMyReport(citizenId: number, reportId: number): Promise<number> {
    const [report] = await this.pg<{ ticket_id: number }[]>`
      SELECT r.ticket_id FROM reports r
      WHERE r.id = ${reportId} AND r.citizen_id = ${citizenId}
    `;
    if (!report) throw new NotFoundException('Report not found');
    return report.ticket_id;
  }

  // One locked answer per (ticket, citizen). A merged-away ticket id
  // resolves to its survivor (following merged_into_ticket_id), and the
  // answer is only ever written against the survivor. Only a citizen with a
  // report on the survivor, or on a ticket merged into it, may answer (403
  // otherwise), and only while the survivor is Resolved (400). A second
  // answer is a 409 and changes nothing: the INSERT's ON CONFLICT, under the
  // survivor's row lock, is the guard.
  //
  // The old ticket-level columns are still written (removed in Phase 8):
  // the first dispute sets disputed_at/dispute_reason and later disputes
  // leave them alone; a confirmation sets resolution_confirmed_at only while
  // both are still empty, exactly as the old UPDATE did. Every dispute
  // notifies the assigned office, in the same transaction. Never a status
  // change and never a scoring input (CLAUDE.md's terminology section); no
  // audit event, since the audit log is for staff actions.
  async answerResolution(
    citizenId: number,
    ticketId: number,
    feedbackType: ResolutionFeedbackType,
    reason: string | null,
  ): Promise<ResolutionFeedbackResult> {
    return this.pg.begin(async (tx) => {
      const [survivor] = await tx<{ id: number }[]>`
        WITH RECURSIVE chain AS (
          SELECT id, merged_into_ticket_id, 0 AS hops FROM tickets WHERE id = ${ticketId}
          UNION ALL
          SELECT t.id, t.merged_into_ticket_id, chain.hops + 1
          FROM tickets t JOIN chain ON t.id = chain.merged_into_ticket_id
          WHERE chain.hops < ${MAX_MERGE_HOPS}
        )
        SELECT id FROM chain WHERE merged_into_ticket_id IS NULL LIMIT 1
      `;
      if (!survivor) throw new NotFoundException('Ticket not found');

      const [ticket] = await tx<
        {
          ticket_id: number;
          status: string;
          assigned_office: 'MEO' | 'MDRRMO';
          merged_into_ticket_id: number | null;
          title: string;
          has_report: boolean;
          receipt_report_id: number | null;
        }[]
      >`
        WITH RECURSIVE family AS (
          SELECT id, 0 AS hops FROM tickets WHERE id = ${survivor.id}
          UNION ALL
          SELECT t.id, family.hops + 1
          FROM tickets t JOIN family ON t.merged_into_ticket_id = family.id
          WHERE family.hops < ${MAX_MERGE_HOPS}
        )
        SELECT t.id AS ticket_id, t.status, t.assigned_office, t.merged_into_ticket_id,
          (SELECT r2.title FROM reports r2 WHERE r2.ticket_id = t.id ORDER BY r2.created_at ASC, r2.id ASC LIMIT 1) AS title,
          EXISTS (
            SELECT 1 FROM reports r3
            WHERE r3.ticket_id IN (SELECT id FROM family) AND r3.citizen_id = ${citizenId}
          ) AS has_report,
          (SELECT r4.id FROM reports r4
            WHERE r4.ticket_id IN (SELECT id FROM family) AND r4.citizen_id = ${citizenId}
            ORDER BY r4.id LIMIT 1) AS receipt_report_id
        FROM tickets t
        WHERE t.id = ${survivor.id}
        FOR UPDATE OF t
      `;
      // Merged between the two reads: nothing is written; asking again
      // reaches the new survivor.
      if (!ticket || ticket.merged_into_ticket_id !== null) {
        throw new ConflictException(
          'This ticket was just merged into another. Please try again.',
        );
      }
      if (!ticket.has_report) {
        throw new ForbiddenException(
          'Only citizens who reported this issue can give feedback on its resolution.',
        );
      }
      if (ticket.status !== 'Resolved') {
        throw new BadRequestException(
          feedbackType === 'DISPUTED'
            ? 'Only resolved tickets can be disputed.'
            : 'Only resolved tickets can be confirmed.',
        );
      }

      const [feedback] = await tx<CitizenResolutionFeedback[]>`
        INSERT INTO resolution_feedback (ticket_id, citizen_id, feedback_type, reason)
        VALUES (${ticket.ticket_id}, ${citizenId}, ${feedbackType}, ${reason})
        ON CONFLICT (ticket_id, citizen_id) DO NOTHING
        RETURNING feedback_type, reason, created_at
      `;
      if (!feedback) {
        throw new ConflictException(
          'You have already given your feedback on this resolution.',
        );
      }

      if (feedbackType === 'DISPUTED') {
        await tx`
          UPDATE tickets
          SET disputed_at = now(), dispute_reason = ${reason}
          WHERE id = ${ticket.ticket_id} AND disputed_at IS NULL
        `;
        await bestEffortNotifications(tx, async (sp) => {
          await this.notifications.createInTx(sp, {
            recipientType: 'admin',
            recipientOffice: ticket.assigned_office,
            type: 'ticket_disputed',
            title: 'Citizen reports issue not fixed',
            message: `A citizen reported that "${ticket.title}" (Ticket #${ticket.ticket_id}) is not actually fixed.`,
            href: `/admin/tickets/${ticket.ticket_id}`,
            entityType: 'ticket',
            entityId: ticket.ticket_id,
          });
        });
      } else {
        await tx`
          UPDATE tickets
          SET resolution_confirmed_at = now()
          WHERE id = ${ticket.ticket_id} AND resolution_confirmed_at IS NULL AND disputed_at IS NULL
        `;
      }

      await notifyFeedbackReceived(
        tx,
        this.notifications,
        ticket.ticket_id,
        citizenId,
        ticket.receipt_report_id,
      );
      return { ticket_id: ticket.ticket_id, feedback };
    });
  }

  async getPublicHazardMapData(citizenId: number) {
    const sql = this.pg;
    const [barangays, tickets] = await Promise.all([
      sql<{ id: number; name: string; geojson: string }[]>`
        SELECT id, name, ST_AsGeoJSON(geom) AS geojson FROM barangays ORDER BY name
      `,
      // Appendix L: "exact pins … are not shown". Coordinates are rounded
      // to 3 decimal places (about 100 m) here, on the server — that
      // precision is our implementation choice for the wireframe's
      // "Approximate" location, not a manuscript-defined value.
      //
      // Order: newest reported first, ties in random order — never id
      // order, so the position keys added below reveal nothing the
      // reported dates in the response don't already show.
      sql<PublicTicketGeoDbRow[]>`
        SELECT
          t.category, t.status, b.name AS barangay_name,
          ROUND(ST_Y(t.geom)::numeric, 3)::float8 AS lat,
          ROUND(ST_X(t.geom)::numeric, 3)::float8 AS lng,
          t.created_at AS reported_at,
          own.id AS own_report_id
        FROM tickets t
        JOIN barangays b ON b.id = t.barangay_id
        LEFT JOIN LATERAL (
          SELECT id FROM reports
          WHERE reports.ticket_id = t.id AND reports.citizen_id = ${citizenId}
          ORDER BY reports.id ASC
          LIMIT 1
        ) own ON true
        WHERE t.status IN ('Reported', 'Under Review', 'In Progress')
          AND COALESCE(t.flagged, false) = false
          AND t.merged_into_ticket_id IS NULL
        ORDER BY t.created_at DESC, random()
      `,
    ]);

    return {
      barangays: {
        type: 'FeatureCollection' as const,
        features: barangays.map((b) => ({
          type: 'Feature' as const,
          properties: { id: b.id, name: b.name },
          geometry: JSON.parse(b.geojson),
        })),
      },
      tickets: withPublicMapPositionKeys(tickets),
    };
  }
}
