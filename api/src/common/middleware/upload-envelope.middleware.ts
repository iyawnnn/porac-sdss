import type { NextFunction, Request, Response } from 'express';

export const MAX_UPLOAD_REQUEST_BYTES = 8 * 1024 * 1024 + 512 * 1024;

export function rejectOversizedUpload(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const contentLength = req.headers['content-length'];
  if (contentLength && Number(contentLength) > MAX_UPLOAD_REQUEST_BYTES) {
    res.status(413).json({
      statusCode: 413,
      message: 'The upload request is too large.',
      error: 'Payload Too Large',
    });
    return;
  }
  next();
}

export const REPORT_BYTES = 10 * 1024 * 1024;
export const REPORT_TOO_LARGE =
  'These photos are too large. Each photo must be under 8 MB and all photos under 10 MB together.';

export function rejectOversizedReport(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (Number(req.headers['content-length']) > REPORT_BYTES + 512 * 1024) {
    res.status(413).json({
      statusCode: 413,
      message: REPORT_TOO_LARGE,
      error: 'Payload Too Large',
    });
    return;
  }
  next();
}
