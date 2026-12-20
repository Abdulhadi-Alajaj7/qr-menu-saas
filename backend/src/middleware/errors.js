import { ApiError } from '../utils/api-error.js';

export function notFound(_req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND' } });
}

export function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  const status = [400, 413, 415].includes(err.status) ? err.status : 500;
  if (status === 500) console.error('Unhandled server error');
  res.status(status).json({ error: { code: status === 400 ? 'BAD_REQUEST' : status === 413 ? 'PAYLOAD_TOO_LARGE' : status === 415 ? 'UNSUPPORTED_MEDIA_TYPE' : 'INTERNAL_ERROR' } });
}
