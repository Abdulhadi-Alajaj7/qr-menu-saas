import { ApiError } from '../utils/api-error.js';
import { PAID_PLAN_CODES } from '../config/plans.js';

const invalid = message => new ApiError(400, 'VALIDATION_ERROR', message);

function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !allowed.includes(key))) {
    throw invalid('Unexpected or invalid request fields');
  }
}

export function mockCheckoutInput(body) {
  fields(body, ['planCode', 'idempotencyKey']);
  if (!PAID_PLAN_CODES.includes(body.planCode)) throw invalid('Select a valid paid demo plan');
  if (typeof body.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(body.idempotencyKey)) {
    throw invalid('Provide an idempotency key with 8-128 letters, numbers, underscores or hyphens');
  }
  return { planCode: body.planCode, idempotencyKey: body.idempotencyKey };
}

export function cancelInput(body) {
  fields(body, []);
}
