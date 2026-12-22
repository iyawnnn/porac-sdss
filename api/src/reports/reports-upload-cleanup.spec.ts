import { MediaService } from '../domain/media.service';
import type { BarangayService } from '../domain/barangay.service';
import type { RateLimitService } from '../domain/ratelimit.service';
import type { OperationalPriorityService } from '../domain/operational-priority.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { HazardInformationService } from '../domain/hazard-information.service';
import type { CitizenSession } from '../auth/session.service';
import { PostgresError, type Sql } from 'postgres';
import { ReportsService } from './reports.service';

const INPUT = {
  title: 'Streetlight out',
  category: 'Streetlight Out',
  citizenSeverity: 'Low',
  lat: 15.06,
  lng: 120.65,
} as const;

function build(
  referenced: boolean,
  referenceError?: Error,
  transactionError: Error = new Error('transaction callback failed'),
) {
  const destroys = jest.fn().mockResolvedValue(undefined);
  const media = {
    prepareUpload: (buffer: Buffer) => Promise.resolve(() => media.uploadImage(buffer)),
    assertSupportedImage: jest.fn().mockResolvedValue(undefined),
    extractExif: jest.fn().mockResolvedValue({
      lat: null,
      lng: null,
      capturedAt: null,
      make: null,
      model: null,
      data: null,
    }),
    computeDHash: jest.fn().mockResolvedValue(null),
    uploadImage: jest.fn().mockResolvedValue({
      url: 'https://res.cloudinary.test/photo.jpg',
      publicId: 'porac-sdss-nextjs/reports/test-id',
    }),
    destroyImages: destroys,
    destroyImageUnlessReferenced: jest.fn(
      async (id: string, check: () => Promise<boolean>) => {
        try {
          if (await check()) media.logUploadOrphanCandidate(id);
          else await destroys([id]);
        } catch {
          media.logUploadOrphanCandidate(id);
        }
      },
    ),
    logUploadOrphanCandidate: jest.fn(),
    hammingDistanceHex: jest.fn(),
  };
  const rateLimit = {
    checkRateLimit: jest.fn().mockResolvedValue({ allowed: true }),
  };
  const queries: string[] = [];
  const pg = ((strings: TemplateStringsArray) => {
    const query = strings.join('?');
    queries.push(query);
    if (query.includes('SELECT EXISTS')) {
      return referenceError
        ? Promise.reject(referenceError)
        : Promise.resolve([{ referenced }]);
    }
    return Promise.resolve([]);
  }) as unknown as Sql;
  (pg as unknown as { begin: jest.Mock }).begin = jest
    .fn()
    .mockRejectedValue(transactionError);

  const service = new ReportsService(
    pg,
    {
      findBarangayForPoint: jest
        .fn()
        .mockResolvedValue({ id: 3, name: 'Porac', viaFallback: false }),
    } as unknown as BarangayService,
    media as unknown as MediaService,
    rateLimit as unknown as RateLimitService,
    {} as OperationalPriorityService,
    {} as NotificationsService,
    {} as HazardInformationService,
  );
  return { service, media, destroys, queries, rateLimit };
}

describe('31,32 report image cleanup after transaction errors', () => {
  it('rejects an oversized image before rate checks, EXIF, hash, or upload', async () => {
    const t = build(false);
    t.media.assertSupportedImage.mockRejectedValue(
      new Error('Photo must be 25 megapixels or smaller.'),
    );
    await expect(
      t.service.submit(
        { citizenId: 19 } as CitizenSession,
        '127.0.0.1',
        INPUT,
        [Buffer.from('oversized image header')],
      ),
    ).rejects.toThrow('Photo must be 25 megapixels or smaller.');
    expect(t.rateLimit.checkRateLimit).not.toHaveBeenCalled();
    expect(t.media.extractExif).not.toHaveBeenCalled();
    expect(t.media.computeDHash).not.toHaveBeenCalled();
    expect(t.media.uploadImage).not.toHaveBeenCalled();
  });

  it('31,32 cleans every attachment on rollback or statement timeout', async () => {
    const t = build(
      false,
      undefined,
      Object.assign(new PostgresError('timeout'), {
        code: '57014',
        message: 'statement timeout',
      }),
    );
    const buffers = ['first', 'second', 'third'].map((id) => {
      t.media.uploadImage.mockResolvedValueOnce({
        url: '/' + id,
        publicId: id,
      });
      return Buffer.from(id);
    });
    await expect(
      t.service.submit(
        { citizenId: 19 } as CitizenSession,
        '127.0.0.1',
        INPUT,
        buffers,
      ),
    ).rejects.toThrow('statement timeout');
    expect(t.destroys.mock.calls).toEqual([
      [['first']],
      [['second']],
      [['third']],
    ]);
  });

  it.each([
    [
      'PostgresError proves rollback',
      false,
      undefined,
      Object.assign(new PostgresError('server error'), {
        message: 'server error',
        code: '40001',
      }),
      true,
      true,
    ],
    [
      'PostgresError 57014 timeout proves rollback',
      false,
      undefined,
      Object.assign(new PostgresError('statement timeout'), {
        message: 'statement timeout',
        code: '57014',
      }),
      true,
      true,
    ],
    [
      'plain callback error proves rollback',
      false,
      undefined,
      new Error('callback failed'),
      true,
      true,
    ],
    [
      'reference query finds the committed report',
      true,
      undefined,
      new Error('callback failed'),
      true,
      false,
    ],
    [
      'reference query fails',
      false,
      new Error('query failed'),
      new Error('callback failed'),
      true,
      false,
    ],
    [
      'CONNECTION_CLOSED leaves outcome ambiguous',
      false,
      undefined,
      Object.assign(new Error('x'), { code: 'CONNECTION_CLOSED' }),
      false,
      false,
    ],
    [
      'ECONNRESET leaves outcome ambiguous',
      false,
      undefined,
      Object.assign(new Error('x'), { code: 'ECONNRESET' }),
      false,
      false,
    ],
  ])(
    '%s',
    async (
      _scenario,
      referenced,
      referenceError,
      transactionError,
      shouldCheckReference,
      shouldDestroy,
    ) => {
      const t = build(referenced, referenceError, transactionError);
      await expect(
        t.service.submit(
          { citizenId: 19 } as CitizenSession,
          '127.0.0.1',
          INPUT,
          [Buffer.from('accepted by the mocked image validator')],
        ),
      ).rejects.toThrow(transactionError.message);
      expect(
        t.queries.some((query) =>
          query.includes('FROM reports WHERE image_url'),
        ),
      ).toBe(shouldCheckReference);
      expect(t.destroys).toHaveBeenCalledTimes(shouldDestroy ? 1 : 0);
      expect(t.media.logUploadOrphanCandidate).toHaveBeenCalledTimes(
        shouldCheckReference && !shouldDestroy
          ? 1
          : shouldCheckReference
            ? 0
            : 1,
      );
    },
  );
});
