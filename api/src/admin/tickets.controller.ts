import {
  BadRequestException,
  Body,
  Controller,
  FileTypeValidator,
  Get,
  MaxFileSizeValidator,
  NotFoundException,
  Param,
  ParseFilePipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { OperationalPriorityService } from '../domain/operational-priority.service';
import { HazardInformationService } from '../domain/hazard-information.service';
import { RainfallContextService } from '../domain/rainfall-context.service';
import { AdminSessionGuard } from '../common/guards/admin-session.guard';
import { OperationalStaffGuard } from '../common/guards/operational-staff.guard';
import { CurrentAdmin } from '../common/decorators/current-admin.decorator';
import type { AdminSession } from '../auth/session.service';
import { BULK_MAX_TICKETS, TicketsService } from './tickets.service';
import {
  OperationalAssessmentService,
  type OperationalAssessmentInput,
} from './operational-assessment.service';
import { RelatedTicketsService } from './related-tickets.service';
import { validateReassignOffice } from './ticket-routing.rules';
import {
  PositiveIntPipe,
  parsePositiveInt,
} from '../common/pipes/positive-int.pipe';

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = /^image\/(jpeg|png|webp)$/;

// Shared by every bulk route. Rejects the request outright (rather than
// skipping bad entries) because a malformed id list means the client is
// broken, not that one ticket is ineligible — the { ok, skipped } contract
// is for per-ticket outcomes only.
function parseTicketIds(value: unknown): number[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new BadRequestException('ticketIds must be a non-empty array');
  }
  if (value.length > BULK_MAX_TICKETS) {
    throw new BadRequestException(
      `ticketIds must contain at most ${BULK_MAX_TICKETS} ids`,
    );
  }
  const ids = value.map((v) => parsePositiveInt(v, 'ticketIds'));
  // De-duplicate: a repeated id would otherwise be advanced twice and write
  // two audit rows for one intent.
  return [...new Set(ids)];
}

@UseGuards(AdminSessionGuard, OperationalStaffGuard)
@Controller('admin/tickets')
export class TicketsController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly operationalPriority: OperationalPriorityService,
    private readonly assessments: OperationalAssessmentService,
    private readonly related: RelatedTicketsService,
    private readonly hazardInformation: HazardInformationService,
    private readonly rainfallContext: RainfallContextService,
  ) {}

  @Get()
  async list(
    @Query() query: Record<string, string | undefined>,
    @CurrentAdmin() admin: AdminSession,
  ) {
    await this.operationalPriority.recalculateActiveTickets();
    const filters = this.tickets.parseTicketQuery(query, admin);
    // viewCounts rides along rather than living on its own route: it labels
    // this exact list, and a separate endpoint would trigger a second
    // recalculation pass for numbers that must agree with the rows already
    // being returned here.
    //
    // The former `recompute` field ({ updated, rain1hMm } — the Hazard
    // Urgency pass and the city-wide rainfall behind the queue's rain
    // banner) was dropped from this response in manuscript revision
    // Phase 1, step 4, and the pass itself stopped running in step 7a.
    const [result, viewCounts] = await Promise.all([
      this.tickets.getTicketsForAdmin(filters),
      this.tickets.getViewCounts(admin),
    ]);
    return { ...result, viewCounts };
  }

  @Get('geo')
  async geo(
    @Query('office') officeParam: string | undefined,
    @CurrentAdmin() admin: AdminSession,
  ) {
    await this.operationalPriority.recalculateActiveTickets();
    const requestedOffice =
      officeParam === 'all' || officeParam === 'MEO' || officeParam === 'MDRRMO'
        ? officeParam
        : undefined;
    return this.tickets.getTicketsGeo(admin, requestedOffice);
  }

  @Get(':id')
  async detail(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
  ) {
    // Matches the original SSR page (app/admin/tickets/[id]/page.tsx),
    // which always recalculated right before reading — otherwise the
    // Operational Priority shown could lag behind the queue by up to the
    // caller's own recalculation cadence. (The Hazard Urgency recompute
    // that also ran here was removed in manuscript revision Phase 1, step 7a.)
    await this.operationalPriority.recalculateActiveTickets();
    const detail = await this.tickets.getTicketDetail(id, admin);
    if (!detail) throw new NotFoundException();
    // Folded into the existing detail response rather than a second
    // frontend fetch (Batch 3 §13) — a plain read, no extra authorization
    // check needed here since getTicketDetail above already enforced
    // assertOfficeAccess for this exact ticket/admin pair.
    const operationalAssessment = await this.assessments.getForTicket(id);
    // DENR-MGB Hazard Information (manuscript revision Phase 4, step 4b),
    // advisory and staff-only, same access as above. When the ticket has no
    // usable result (not yet checked, or temporarily unavailable for over 10
    // minutes) a background lookup starts here and is not awaited.
    const hazardInformation = await this.hazardInformation.forTicketDetail(
      detail.ticket,
    );
    // Rainfall context (manuscript revision Phase 4, step 4c), advisory and
    // staff-only, same access as above. When an active applicable ticket
    // has no reading or one over 10 minutes old, a background refresh
    // starts here and is not awaited.
    const rainfallContext = await this.rainfallContext.forTicketDetail(
      detail.ticket,
    );
    return {
      ...detail,
      operationalAssessment,
      hazardInformation,
      rainfallContext,
    };
  }

  // Staff Retry for Hazard Information: same 403/404 as Ticket Detail, 409
  // for a merged-away or closed ticket or a category without a lookup, 429
  // within 60 s of the ticket's last attempt. Waits for the lookup (at most
  // 8 s) and returns the new state.
  @Post(':id/hazard-information/retry')
  async retryHazardInformation(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
  ) {
    return this.hazardInformation.retry(id, admin);
  }

  // Staff Refresh for the rainfall context: same 403/404 as Ticket Detail,
  // 409 for a merged-away or closed ticket or a category without rainfall
  // context, 429 within 60 s of the ticket's last check, 500 "Rainfall could
  // not be recorded" when the row could not be written. Waits for the call
  // (at most 5 s) and returns the new state.
  @Post(':id/rainfall-context/refresh')
  async refreshRainfallContext(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
  ) {
    return this.rainfallContext.manualRefresh(id, admin);
  }

  @Post(':id/assessment')
  async saveAssessment(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
    @Body() body: OperationalAssessmentInput,
  ) {
    const assessment = await this.assessments.upsert(id, admin, body);
    return { ok: true, assessment };
  }

  @Get(':id/priority-context')
  async priorityContext(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
  ) {
    const context = await this.tickets.getTicketPriorityContext(id, admin);
    if (!context) throw new NotFoundException();
    return context;
  }

  // Suggested related tickets (manuscript revision Phase 3, step 3c):
  // read-only, same 403/404 as GET /admin/tickets/:id, own office only.
  @Get(':id/related-candidates')
  async relatedCandidates(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
  ) {
    const related = await this.related.forTicket(id, admin);
    if (!related) throw new NotFoundException();
    return related;
  }

  // These MUST stay declared above the @Post(':id/...') routes below. Nest
  // matches in declaration order, and 'bulk/reassign' matches the pattern
  // ':id/reassign' with :id = 'bulk' — which resolves to PositiveIntPipe and
  // fails as "numeric string is expected" instead of reaching this handler.
  // A literal path segment does not win over a parameter by being more
  // specific; only declaration order decides.
  //
  // These return 200 with a { ok, skipped } body even when nothing moved:
  // a bulk action over a mixed selection has no single HTTP status that is
  // honest, and the caller needs the per-ticket reasons either way.
  @Post('bulk/advance-status')
  async bulkAdvanceStatus(
    @CurrentAdmin() admin: AdminSession,
    @Body('ticketIds') ticketIds: unknown,
  ) {
    return this.tickets.bulkAdvanceStatus(parseTicketIds(ticketIds), admin);
  }

  @Post('bulk/reassign')
  async bulkReassign(
    @CurrentAdmin() admin: AdminSession,
    @Body('ticketIds') ticketIds: unknown,
    @Body('toOffice') toOffice: unknown,
    @Body('reason') reason: unknown,
  ) {
    return this.tickets.bulkReassign(
      parseTicketIds(ticketIds),
      admin,
      validateReassignOffice(toOffice),
      reason,
    );
  }

  // FileInterceptor passes non-multipart requests straight through with no
  // file attached, so this one route handles both the plain-POST status
  // transitions and the Resolved-with-photo case, matching the original
  // conditional-on-content-type Next handler.
  @Post(':id/status')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: {
        fileSize: MAX_UPLOAD_BYTES,
        files: 1,
        fields: 3,
        fieldSize: 16 * 1024,
        // Busboy emits partsLimit when it reaches the limit (three fields and one file).
        parts: 5,
      },
    }),
  )
  // Resolving (In Progress -> Resolved) needs `outcome`
  // (MUNICIPAL_ACTION_COMPLETED | EXTERNAL_REFERRAL) and non-blank `notes`;
  // the photo stays optional (manuscript revision Phase 5, step 5c). Other
  // steps ignore all three.
  async advanceStatus(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
    @Body('notes') notes: unknown,
    @Body('outcome') outcome: unknown,
    @Body('expectedStatus') expectedStatus: unknown,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: false,
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_UPLOAD_BYTES }),
          new FileTypeValidator({ fileType: ALLOWED_IMAGE_TYPES }),
        ],
      }),
    )
    image: Express.Multer.File | undefined,
  ) {
    const result = await this.tickets.advanceStatus(
      id,
      admin,
      notes,
      image?.buffer,
      outcome,
      expectedStatus,
    );
    return { ok: true, ...result };
  }

  // Return a Resolved External Referral ticket to Under Review after a
  // wrong referral (manuscript revision Phase 5, step 5c), with a required
  // reason: 400 bad reason, 403 not this office's ticket (Focal and the
  // System Administrator never reach here — OperationalStaffGuard), 409
  // merged away, not Resolved, legacy, or not an External Referral.
  @Post(':id/return-to-review')
  async returnToReview(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
    @Body('reason') reason: unknown,
  ) {
    const result = await this.tickets.returnToReview(id, admin, reason);
    return { ok: true, ...result };
  }

  // Manual routing (manuscript revision Phase 5, step 5a): REASSIGN to the
  // other office or REFER to an external agency, each with a required
  // reason. The service validates the body and applies the routing rule
  // (ticket-routing.rules.ts): 400 bad input or a no-op destination, 403
  // not this office's ticket, 409 merged away / Rejected / an active Work
  // Order. Focal reaches the same service methods through
  // /admin/intake/:reportId/reassign|refer.
  @Post(':id/reassign')
  async reassign(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
    @Body('toOffice') toOffice: unknown,
    @Body('reason') reason: unknown,
  ) {
    const result = await this.tickets.reassignOffice(
      id,
      admin,
      validateReassignOffice(toOffice),
      reason,
    );
    return { ok: true, assignedOffice: result.assignedOffice };
  }

  @Post(':id/refer')
  async refer(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
    @Body('agency') agency: unknown,
    @Body('reason') reason: unknown,
  ) {
    await this.tickets.logReferral(id, admin, agency, reason);
    return { ok: true };
  }

  @Post(':id/reject')
  async reject(
    @Param('id', PositiveIntPipe) id: number,
    @CurrentAdmin() admin: AdminSession,
    @Body('reason') reason: unknown,
  ) {
    if (typeof reason !== 'string') {
      throw new BadRequestException('reason is required');
    }
    const result = await this.tickets.rejectTicket(id, admin, reason);
    return { ok: true, ...result };
  }
}
