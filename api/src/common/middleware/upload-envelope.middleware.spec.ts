import type { NextFunction, Request, Response } from 'express';
import { HttpException } from '@nestjs/common';
import { transformException } from '@nestjs/platform-express/multer/multer/multer.utils';
import {
  MAX_UPLOAD_REQUEST_BYTES,
  rejectOversizedUpload,
} from './upload-envelope.middleware';

describe('upload envelope and Multer limits', () => {
  it('returns 413 when Content-Length exceeds the 8.5 MiB route cap', () => {
    const req = { headers: { 'content-length': String(MAX_UPLOAD_REQUEST_BYTES + 1) } } as Request;
    const response = { json: jest.fn() };
    const statusMock = jest.fn(() => response);
    const res = { status: statusMock } as unknown as Response;
    const next = jest.fn() as NextFunction;

    rejectOversizedUpload(req, res, next);

    expect(statusMock).toHaveBeenCalledWith(413);
    expect(next).not.toHaveBeenCalled();
  });

  it('passes when Content-Length is missing or within the cap', () => {
    const next = jest.fn() as NextFunction;
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response;

    rejectOversizedUpload({ headers: {} } as Request, res, next);
    rejectOversizedUpload(
      { headers: { 'content-length': String(MAX_UPLOAD_REQUEST_BYTES) } } as Request,
      res,
      next,
    );

    expect(next).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['LIMIT_FIELD_COUNT', 'Too many fields', 400],
    ['LIMIT_PART_COUNT', 'Too many parts', 400],
    ['LIMIT_FILE_SIZE', 'File too large', 413],
  ])('maps %s to HTTP %i', (code, message, status) => {
    const transformed = transformException(Object.assign(new Error(message), { code }));
    expect(transformed).toBeInstanceOf(HttpException);
    expect((transformed as HttpException).getStatus()).toBe(status);
  });
});
