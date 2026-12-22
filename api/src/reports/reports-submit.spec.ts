import {
  ReportsService,
  OUTSIDE_MUNICIPALITY_MESSAGE,
} from './reports.service';
import type { CitizenSession } from '../auth/session.service';
import { MediaService } from '../domain/media.service';
import sharp from 'sharp';

const input = {
  title: 'Street',
  category: 'Localized Flooding',
  citizenSeverity: 'Low',
  lat: 15.06,
  lng: 120.54,
  clientSubmissionId: '10000000-0000-4000-8000-000000000001',
} as const;
const photos = ['a', 'b', 'c'].map((x) => Buffer.from(x));
const winner = {
  reportId: 7,
  ticketId: 8,
  trackingReference: 'PRC-2026-000007',
  barangay: 'Town',
  assignedOffice: 'MDRRMO',
  needsReview: true,
};
function setup() {
  const lookup = jest
    .fn<Promise<(typeof winner)[]>, unknown[]>()
    .mockResolvedValue([]);
  const recent = jest
    .fn<Promise<{ id: number; image_phash: string }[]>, []>()
    .mockResolvedValue([]);
  const statements: { query: string; values: unknown[] }[] = [];
  const query = (parts: TemplateStringsArray, ...values: unknown[]) => {
    const query = parts.join('?');
    statements.push({ query, values });
    if (query.includes('client_submission_id') && query.includes('SELECT'))
      return lookup(...values);
    if (query.includes('FROM report_attachments') && query.includes('30 days'))
      return recent();
    if (query.includes('INSERT INTO tickets')) return [{ id: 8 }];
    if (query.includes('INSERT INTO reports'))
      return [{ id: 7, tracking_reference: winner.trackingReference }];
    if (query.includes('SELECT EXISTS')) return [{ referenced: false }];
    return [];
  };
  const begin = jest.fn((fn: (tx: typeof query) => Promise<unknown>) =>
    fn(query),
  );
  const pg = Object.assign(query, { begin });
  const findBarangayForPoint = jest
    .fn()
    .mockResolvedValue({ name: 'Town', id: 1 });
  const media = {
    prepareUpload: jest.fn((b: Buffer) => Promise.resolve(() => media.uploadImage(b))),
    assertSupportedImage: jest.fn().mockResolvedValue(undefined),
    extractExif: jest.fn().mockResolvedValue({
      lat: null,
      lng: null,
      capturedAt: null,
      data: null,
    }),
    computeDHash: jest.fn().mockResolvedValue('0000000000000000'),
    hammingDistanceHex: jest.fn().mockReturnValue(10),
    uploadImage: jest.fn((b: Buffer) =>
      Promise.resolve({ url: b.toString(), publicId: 'id-' + b.toString() }),
    ),
    destroyImages: jest.fn().mockResolvedValue(undefined),
    destroyImageUnlessReferenced: jest.fn().mockResolvedValue(undefined),
  };
  const checkRateLimit = jest.fn().mockResolvedValue({ allowed: true });
  const recordRateLimitEvent = jest.fn(),
    createInTx = jest.fn(),
    recalculateActiveTickets = jest.fn();
  const service = new ReportsService(
    pg as never,
    { findBarangayForPoint } as never,
    media as never,
    { checkRateLimit, recordRateLimitEvent } as never,
    { recalculateActiveTickets } as never,
    { createInTx } as never,
    { triggerForNewTicket: jest.fn() } as never,
  );
  const submit = (
    files = photos,
    id = 1,
    title = 'Street',
    clientSubmissionId: string | undefined = input.clientSubmissionId,
  ) =>
    service.submit(
      { citizenId: id } as CitizenSession,
      '127.0.0.1',
      { ...input, title, clientSubmissionId: clientSubmissionId || undefined },
      files,
    );
  const inserts = (table: string) =>
    statements
      .filter((s) => s.query.includes('INSERT INTO ' + table))
      .map((s) => s.values);
  return {
    submit,
    lookup,
    recent,
    begin,
    media,
    checkRateLimit,
    recordRateLimitEvent,
    createInTx,
    recalculateActiveTickets,
    findBarangayForPoint,
    inserts,
  };
}

it('3,7,10,13,15,17–19 stores ordered evidence, one event, ticket, report and notification set', async () => {
  const t = setup();
  const at = (hours: number) => new Date(Date.now() - hours * 3600000);
  t.media.extractExif
    .mockResolvedValueOnce({
      ...input,
      capturedAt: at(0),
      data: { make: 'one' },
    })
    .mockResolvedValueOnce({ lat: 1, lng: 1, capturedAt: at(25), data: null })
    .mockResolvedValueOnce({
      lat: null,
      lng: null,
      capturedAt: at(-4),
      data: null,
    });
  expect(await t.submit()).toMatchObject({ ...winner, replayed: false });
  expect(t.recordRateLimitEvent).toHaveBeenCalledTimes(1);
  expect(t.createInTx).toHaveBeenCalledTimes(2);
  expect(t.inserts('tickets')).toHaveLength(1);
  expect(t.inserts('reports')).toHaveLength(1);
  const rows = t.inserts('report_attachments');
  expect(rows.map((row) => row.slice(0, 3))).toEqual([
    [7, 1, 'a'],
    [7, 2, 'b'],
    [7, 3, 'c'],
  ]);
  expect(rows.map((row) => row.at(-1))).toEqual([
    [],
    ['LOCATION_MISMATCH', 'STALE_EVIDENCE'],
    ['TIMESTAMP_ANOMALY'],
  ]);
  expect(t.inserts('reports')[0]).toContainEqual([
    'LOCATION_MISMATCH',
    'STALE_EVIDENCE',
    'TIMESTAMP_ANOMALY',
  ]);
  expect(t.recent).toHaveBeenCalledTimes(1);
});
it('2,8,9,11,17,28,40 a keyless resubmission matches an earlier attachment and missing metadata propagates', async () => {
  const t = setup();
  await t.submit([photos[0]]);
  t.recent.mockResolvedValue([{ id: 7, image_phash: '0000000000000000' }]);
  await t.submit([photos[0]], 1, 'Again', '');
  expect(t.lookup).toHaveBeenCalledTimes(1);
  expect(t.inserts('reports')).toHaveLength(2);
  for (const table of ['reports', 'report_attachments'])
    expect(t.inserts(table)[1]).toContainEqual([
      'MISSING_METADATA',
      'DUPLICATE_IMAGE:7',
    ]);
});
it('12 only the second photo has GPS', async () => {
  const t = setup();
  t.media.extractExif
    .mockResolvedValueOnce({
      lat: null,
      lng: null,
      capturedAt: null,
      data: null,
    })
    .mockResolvedValueOnce({ lat: 1, lng: 1, capturedAt: null, data: null });
  await t.submit(photos.slice(0, 2));
  expect(t.inserts('report_attachments').map((row) => row.at(-1))).toEqual([
    ['MISSING_METADATA'],
    ['LOCATION_MISMATCH', 'MISSING_METADATA'],
  ]);
});
it('21 prepares all photos after screening originals and before starting any upload', async () => {
  const t = setup();
  t.media.prepareUpload.mockRejectedValueOnce(new Error('decode failed'));
  await expect(t.submit()).rejects.toThrow('decode failed');
  expect(t.media.extractExif.mock.calls.map(([file]) => file)).toEqual(photos);
  expect(t.media.computeDHash.mock.calls.map(([file]) => file)).toEqual(photos);
  expect(t.media.prepareUpload.mock.calls).toEqual(photos.map((file, i) => [file, i + 1]));
  expect(t.media.uploadImage).not.toHaveBeenCalled();
  expect(t.begin).not.toHaveBeenCalled();
});
it('29 failed second upload cleans successful siblings and skips the transaction', async () => {
  const t = setup();
  t.media.computeDHash.mockResolvedValue(null);
  t.media.uploadImage
    .mockResolvedValueOnce({ url: 'a', publicId: 'id-a' })
    .mockRejectedValueOnce(Error('storage'));
  await expect(t.submit()).rejects.toMatchObject({
    status: 503,
    message:
      "We couldn't save your photos. Your report was not submitted. Please try again.",
  });
  expect(t.media.destroyImages).toHaveBeenCalledWith(['id-a', 'id-c']);
  expect(t.begin).not.toHaveBeenCalled();
  expect(t.recent).not.toHaveBeenCalled();
});
it('34,35,39,42 replays before exhausted quota or any write, even for changed payloads', async () => {
  const t = setup();
  t.lookup.mockResolvedValue([winner]);
  t.checkRateLimit.mockResolvedValue({ allowed: false });
  expect(await t.submit(photos, 1, 'Different')).toEqual({
    ...winner,
    replayed: true,
  });
  expect(t.checkRateLimit).not.toHaveBeenCalled();
  expect(t.media.uploadImage).not.toHaveBeenCalled();
  expect(t.begin).not.toHaveBeenCalled();
});
it('36 a post-commit failure keeps the assets and a retry replays', async () => {
  const t = setup();
  t.recalculateActiveTickets.mockRejectedValue(Error('post-commit'));
  await expect(t.submit()).rejects.toThrow('post-commit');
  t.lookup.mockResolvedValue([winner]);
  expect(await t.submit()).toEqual({ ...winner, replayed: true });
  expect(t.begin).toHaveBeenCalledTimes(1);
  expect(t.media.destroyImages).not.toHaveBeenCalled();
  expect(t.media.destroyImageUnlessReferenced).not.toHaveBeenCalled();
});
it('37 unique-index loser cleans only its uploads and returns the winner', async () => {
  const t = setup();
  t.begin.mockRejectedValueOnce(
    Object.assign(Error('duplicate'), {
      code: '23505',
      constraint_name: 'reports_citizen_submission_unique',
    }),
  );
  t.lookup.mockResolvedValueOnce([]).mockResolvedValueOnce([winner]);
  expect(await t.submit()).toEqual({ ...winner, replayed: true });
  expect(t.media.destroyImages).toHaveBeenCalledWith(['id-a', 'id-b', 'id-c']);
  expect(t.recalculateActiveTickets).not.toHaveBeenCalled();
});
it('38 scopes the same key to each citizen', async () => {
  const t = setup();
  await t.submit(photos, 1);
  await t.submit(photos, 2);
  expect(t.lookup.mock.calls).toEqual([
    [1, input.clientSubmissionId],
    [2, input.clientSubmissionId],
  ]);
  expect(t.inserts('reports')).toHaveLength(2);
});
it('41,43 rejects exhausted quota and out-of-town pins before uploads', async () => {
  const t = setup();
  t.checkRateLimit.mockResolvedValueOnce({ allowed: false });
  await expect(t.submit()).rejects.toMatchObject({ status: 429 });
  t.findBarangayForPoint.mockResolvedValue(null);
  await expect(t.submit()).rejects.toThrow(OUTSIDE_MUNICIPALITY_MESSAGE);
  expect(t.media.uploadImage).not.toHaveBeenCalled();
});
it.each(['png', 'webp'] as const)(
  '28 %s without capture time is flagged',
  async (format) => {
    const file = await sharp({
      create: { width: 2, height: 2, channels: 3, background: 'white' },
    })
      .toFormat(format)
      .toBuffer();
    const t = setup();
    t.media.extractExif.mockResolvedValue(
      await new MediaService().extractExif(file),
    );
    await t.submit([file]);
    expect(t.inserts('report_attachments')[0].at(-1)).toEqual([
      'MISSING_METADATA',
    ]);
  },
);

it('25 identifies the oversized photo before decode', async () => {
  const buffer = await sharp({
    create: { width: 5001, height: 5000, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  await expect(
    new MediaService().assertSupportedImage(buffer, 2),
  ).rejects.toThrow('Photo 2 is too large. Please choose a smaller photo.');
});
