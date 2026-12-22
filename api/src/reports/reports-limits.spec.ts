import {
  type ExecutionContext,
  type INestApplication,
  FileTypeValidator,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Server } from 'node:http';
import { CitizenSessionGuard } from '../common/guards/citizen-session.guard';
import { ReferenceLookupRateLimitGuard } from '../common/guards/reference-lookup-rate-limit.guard';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ReportsModule } from './reports.module';

describe('POST /reports multipart limits', () => {
  let app: INestApplication<Server>;
  const submit = jest.fn<
    Promise<unknown>,
    [unknown, string, unknown, Buffer[]]
  >();
  const post = () =>
    request(app.getHttpServer()).post('/reports').field({
      title: 'Test',
      category: 'Streetlight Out',
      citizen_severity: 'Low',
      lat: '15.06',
      lng: '120.54',
    });
  const one = Buffer.from('one');
  const two = Buffer.from('two');
  const size =
    'These photos are too large. Each photo must be under 8 MB and all photos under 10 MB together.';
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [{ provide: ReportsService, useValue: { submit } }],
    })
      .overrideGuard(CitizenSessionGuard)
      .useValue({
        canActivate(ctx: ExecutionContext) {
          ctx
            .switchToHttp()
            .getRequest<{ citizenSession: object }>().citizenSession = {
            citizenId: 1,
          };
          return true;
        },
      })
      .overrideGuard(ReferenceLookupRateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    submit.mockReset();
  });
  it('16 offers no evidence edit or delete route', () => {
    for (const method of Object.getOwnPropertyNames(
      ReportsController.prototype,
    )) {
      const handler = Object.getOwnPropertyDescriptor(
        ReportsController.prototype,
        method,
      )?.value as object;
      expect(String(Reflect.getMetadata('path', handler))).not.toMatch(
        /attachments|photos/,
      );
    }
  });
  it('1 requires a photo', async () => {
    await post()
      .expect(400)
      .expect(({ body }: { body: { message: string } }) =>
        expect(body.message).toBe('Attach at least one photo.'),
      );
  });
  it.each([
    ['4', ['images', 'images', 'images', 'images']],
    ['5', ['image', 'images']],
    ['5', ['image', 'image']],
    ['4', ['other']],
  ] as const)('%s rejects invalid file fields %j', async (_, names) => {
    const req = post();
    for (const name of names) req.attach(name, one, 'x.jpg');
    await req
      .expect(400)
      .expect(({ body }: { body: { message: string } }) =>
        expect(body.message).toBe('You can attach up to 3 photos.'),
      );
    expect(submit).not.toHaveBeenCalled();
  });
  it('6 rejects identical bytes even with different names', async () => {
    await post()
      .attach('images', one, 'a.jpg')
      .attach('images', one, 'b.png')
      .expect(400)
      .expect(({ body }: { body: { message: string } }) =>
        expect(body.message).toBe(
          'The same photo was attached more than once.',
        ),
      );
  });
  it('20 rejects renamed files by content', async () => {
    await post()
      .attach('images', one, 'a.jpg')
      .expect(400)
      .expect(({ body }: { body: { message: string } }) =>
        expect(body.message).toBe(
          "Photo 1 isn't a supported image (JPG, PNG or WebP).",
        ),
      );
  });
  it('22 bounds individual files', async () => {
    await post()
      .attach('images', Buffer.alloc(8 * 1024 * 1024 + 1), 'a.jpg')
      .expect(413)
      .expect(({ body }: { body: { message: string } }) =>
        expect(body.message).toBe(size),
      );
  });
  it('23,24 bounds the sum independently of envelope middleware', async () => {
    await post()
      .attach('images', Buffer.alloc(6 * 1024 * 1024), 'a.jpg')
      .attach('images', Buffer.alloc(5 * 1024 * 1024), 'b.jpg')
      .expect(413)
      .expect(({ body }: { body: { message: string } }) =>
        expect(body.message).toBe(size),
      );
  });
  it('23,24 accepts chunked and exactly 10.5 MiB, refuses larger envelopes before buffering', () => {
    const next = jest.fn(),
      json = jest.fn(),
      status = jest.fn(() => ({ json }));
    const apply = jest.fn(() => ({ forRoutes: jest.fn() }));
    new ReportsModule().configure({ apply } as never);
    const middleware = (
      apply.mock.calls as unknown as [
        (req: unknown, res: unknown, next: unknown) => void,
      ][]
    )[0][0];
    for (const length of [undefined, '11010048', '11010049'])
      middleware({ headers: { 'content-length': length } }, { status }, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(status).toHaveBeenCalledWith(413);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ message: size }),
    );
  });
  it('34,35,40 accepts legacy and ordered new photos and returns only the result', async () => {
    jest.spyOn(FileTypeValidator.prototype, 'isValid').mockResolvedValue(true);
    submit
      .mockResolvedValueOnce({ reportId: 1, replayed: false })
      .mockResolvedValueOnce({ reportId: 1, replayed: true });
    await post().attach('image', one, 'a.jpg').expect(201, { reportId: 1 });
    await post()
      .attach('images', two, 'b.jpg')
      .attach('images', one, 'a.jpg')
      .expect(200, { reportId: 1 });
    expect(submit.mock.calls[1][3]).toEqual([two, one]);
  });
  it('rejects noncanonical submission keys', async () => {
    jest.spyOn(FileTypeValidator.prototype, 'isValid').mockResolvedValue(true);
    await post()
      .field('client_submission_id', 'AAAA0000-0000-4000-8000-000000000001')
      .attach('image', one, 'a.jpg')
      .expect(400);
    expect(submit).not.toHaveBeenCalled();
  });
});
