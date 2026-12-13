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
