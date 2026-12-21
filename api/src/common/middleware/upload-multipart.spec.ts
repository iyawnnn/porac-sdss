import type { ExecutionContext, NestInterceptor, Type } from '@nestjs/common';
import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { Readable } from 'node:stream';
import { of } from 'rxjs';
import { TicketsController } from '../../admin/tickets.controller';
import { ReportsController } from '../../reports/reports.controller';

async function parseForm(handler: object, fields: string[], files: number) {
  const boundary = 'upload-multipart-test';
  const body = Buffer.concat([
    ...fields.map((field) =>
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${field}"\r\n\r\nvalue\r\n`,
      ),
    ),
    ...Array.from({ length: files }, () =>
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="photo.jpg"\r\nContent-Type: image/jpeg\r\n\r\nphoto bytes\r\n`,
      ),
    ),
    Buffer.from(`--${boundary}--\r\n`),
  ]);
  const req = Object.assign(Readable.from([body]), {
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
      'content-length': String(body.length),
    },
    body: {} as Record<string, string>,
    files: undefined as Record<string, Express.Multer.File[]> | undefined,
    file: undefined as Express.Multer.File | undefined,
  });
  const interceptors = Reflect.getMetadata(
    INTERCEPTORS_METADATA,
    handler,
  ) as Type<NestInterceptor>[];
  const Interceptor = interceptors[interceptors.length - 1];
  const context = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }),
  } as ExecutionContext;
  await new Interceptor().intercept(context, { handle: () => of(null) });
  return req;
}

describe.each([
  {
    name: 'citizen report',
    handler: ReportsController.prototype.submit,
    fields: [
      'title',
      'category',
      'description',
      'citizen_severity',
      'lat',
      'lng',
      'client_submission_id',
      'field8',
      'field9',
      'field10',
      'field11',
      'field12',
    ],
  },
  {
    name: 'staff resolution',
    handler: TicketsController.prototype.advanceStatus,
    fields: ['outcome', 'notes', 'expectedStatus'],
  },
])('$name multipart interceptor', ({ name, handler, fields }) => {
  it('accepts every form field and one image', async () => {
    const req = await parseForm(handler, fields, 1);
    expect(Object.keys(req.body)).toEqual(fields);
    expect((req.file ?? req.files?.image?.[0])?.buffer.toString()).toBe(
      'photo bytes',
    );
  });

  it('rejects one extra field with the Multer field-count error', async () => {
    await expect(
      parseForm(handler, [...fields, 'extra'], 1),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Too many fields',
    });
  });

  it('rejects a second image', async () => {
    await expect(parseForm(handler, fields, 2)).rejects.toMatchObject({
      status: 400,
      message:
        name === 'citizen report'
          ? 'Unexpected field - image'
          : 'Too many files',
    });
  });
});

it('accepts all staff resolution fields without an image', async () => {
  const fields = ['outcome', 'notes', 'expectedStatus'];
  const req = await parseForm(
    TicketsController.prototype.advanceStatus,
    fields,
    0,
  );
  expect(Object.keys(req.body)).toEqual(fields);
  expect(req.file).toBeUndefined();
});
