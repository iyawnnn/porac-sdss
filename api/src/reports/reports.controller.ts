import {
  BadRequestException,
  Body,
  Controller,
  FileTypeValidator,
  Get,
  HttpCode,
  HttpStatus,
  PayloadTooLargeException,
  Res,
  type NestInterceptor,
  NotFoundException,
  Param,
  ParseFilePipe,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { PositiveIntPipe } from '../common/pipes/positive-int.pipe';
import { catchError } from 'rxjs';
import {
  REPORT_BYTES,
  REPORT_TOO_LARGE,
} from '../common/middleware/upload-envelope.middleware';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { clientIp } from '../common/utils/client-ip';
import { z } from 'zod';
import { CitizenSessionGuard } from '../common/guards/citizen-session.guard';
import { ReferenceLookupRateLimitGuard } from '../common/guards/reference-lookup-rate-limit.guard';
import { CurrentCitizen } from '../common/decorators/current-citizen.decorator';
import type { CitizenSession } from '../auth/session.service';
import { reportSchema, MAX_REPORT_PHOTOS } from '../contracts/schemas';
import { ReportsService } from './reports.service';
import { parseMyReportsQuery } from './my-reports-query';

// The one 404 message for every reference that does not resolve to the
// citizen's own report.
export const REFERENCE_NOT_FOUND_MESSAGE =
  'No report found with that reference.';

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = /^image\/(jpeg|png|webp)$/;

const PHOTO_LIMIT = 'You can attach up to 3 photos.';
const uploadErrors: NestInterceptor = {
  intercept: (_, next) =>
    next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof PayloadTooLargeException)
          throw new PayloadTooLargeException(REPORT_TOO_LARGE);
        if (
          error instanceof BadRequestException &&
          /^(Too many files|Unexpected field)/.test(error.message)
        )
          throw new BadRequestException(PHOTO_LIMIT);
        throw error;
      }),
    ),
};

@UseGuards(CitizenSessionGuard)
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post('reports')
  @UseInterceptors(
    uploadErrors,
    FileFieldsInterceptor(
      [
        { name: 'images', maxCount: MAX_REPORT_PHOTOS },
        { name: 'image', maxCount: 1 },
      ],
      {
        limits: {
          files: MAX_REPORT_PHOTOS,
          fileSize: MAX_UPLOAD_BYTES,
          fields: 12,
          fieldSize: 16 * 1024,
          parts: 20,
        },
      },
    ),
  )
  async submit(
    @Req() req: Request,
    @CurrentCitizen() citizen: CitizenSession,
    @Body() body: Record<string, string | undefined>,
    @UploadedFiles()
    files:
      | { image?: Express.Multer.File[]; images?: Express.Multer.File[] }
      | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (files?.images && files.image)
      throw new BadRequestException(PHOTO_LIMIT);
    const photos = files?.images ?? files?.image ?? [];
    if (!photos.length)
      throw new BadRequestException('Attach at least one photo.');
    if (photos.reduce((sum, file) => sum + file.size, 0) > REPORT_BYTES)
      throw new PayloadTooLargeException(REPORT_TOO_LARGE);
    for (const [index, file] of photos.entries()) {
      if (
        photos.slice(0, index).some((other) => other.buffer.equals(file.buffer))
      )
        throw new BadRequestException(
          'The same photo was attached more than once.',
        );
    }
    for (const [index, file] of photos.entries()) {
      await new ParseFilePipe({
        validators: [new FileTypeValidator({ fileType: ALLOWED_IMAGE_TYPES })],
        exceptionFactory: () =>
          new BadRequestException(
            `Photo ${index + 1} isn't a supported image (JPG, PNG or WebP).`,
          ),
      }).transform(file);
    }
    const parsed = reportSchema.safeParse({
      clientSubmissionId: body.client_submission_id,
      title: body.title,
      description: body.description,
      category: body.category,
      citizenSeverity: body.citizen_severity,
      lat: body.lat,
      lng: body.lng,
    });
    if (!parsed.success) {
      throw new BadRequestException(z.flattenError(parsed.error));
    }

    const ip = clientIp(req);
    const { replayed, ...result } = await this.reports.submit(
      citizen,
      ip,
      parsed.data,
      photos.map((file) => file.buffer),
    );
    if (replayed) res.status(HttpStatus.OK);
    return result;
  }

  @Get('reports/mine')
  mine(@CurrentCitizen() citizen: CitizenSession) {
    return this.reports.getMyReports(citizen.citizenId);
  }

  // UI Phase 2C: searched, filtered, sorted and paginated in SQL (see getMyReportsPage). Declared
  // before reports/mine/:id so "page" is never parsed as a report id.
  @Get('reports/mine/page')
  minePage(
    @CurrentCitizen() citizen: CitizenSession,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.reports.getMyReportsPage(citizen.citizenId, parseMyReportsQuery(query));
  }

  // Owner-only tracking-reference lookup (manuscript revision Phase 6, step
  // 6b): { id } of the signed-in citizen's own report. A malformed
  // reference, a missing one and another citizen's all get the same 404
  // with the same body (REFERENCE_NOT_FOUND_MESSAGE), so nothing about other citizens'
  // reports can be learned. Throttled per citizen
  // (ReferenceLookupRateLimitGuard, 30 a minute).
  @Get('reports/mine/by-reference/:ref')
  @UseGuards(ReferenceLookupRateLimitGuard)
  async mineByReference(
    @CurrentCitizen() citizen: CitizenSession,
    @Param('ref') ref: string,
  ) {
    const found = await this.reports.findMyReportIdByReference(
      citizen.citizenId,
      ref,
    );
    if (!found) throw new NotFoundException(REFERENCE_NOT_FOUND_MESSAGE);
    return found;
  }

  @Get('reports/mine/:id')
  async mineDetail(
    @CurrentCitizen() citizen: CitizenSession,
    @Param('id', PositiveIntPipe) id: number,
  ) {
    const detail = await this.reports.getMyReportDetail(citizen.citizenId, id);
    if (!detail) throw new NotFoundException();
    return detail;
  }

  @Get('public-map')
  publicMap(@CurrentCitizen() citizen: CitizenSession) {
    return this.reports.getPublicHazardMapData(citizen.citizenId);
  }

  @Post('reports/mine/:id/dispute')
  @HttpCode(HttpStatus.OK)
  async dispute(
    @CurrentCitizen() citizen: CitizenSession,
    @Param('id', PositiveIntPipe) id: number,
    @Body('reason') reason: unknown,
  ) {
    if (typeof reason !== 'string') {
      throw new BadRequestException('A short reason is required.');
    }
    const result = await this.reports.disputeReport(
      citizen.citizenId,
      id,
      reason,
    );
    return { ok: true, ...result };
  }

  @Post('reports/mine/:id/confirm-resolution')
  @HttpCode(HttpStatus.OK)
  async confirmResolution(
    @CurrentCitizen() citizen: CitizenSession,
    @Param('id', PositiveIntPipe) id: number,
  ) {
    const result = await this.reports.confirmResolution(citizen.citizenId, id);
    return { ok: true, ...result };
  }
}
