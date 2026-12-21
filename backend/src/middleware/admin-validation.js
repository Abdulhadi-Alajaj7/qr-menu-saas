import { ApiError } from '../utils/api-error.js';
import { PLAN_CODES } from '../config/plans.js';
import { AUDIT_ACTIONS } from '../models/admin-audit.model.js';

const invalid = message => new ApiError(400, 'VALIDATION_ERROR', message);
const ID = /^[a-f0-9]{24}$/i;
const statuses = ['active', 'inactive'];

function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    Object.keys(value).some(key => !allowed.includes(key))) throw invalid('Unexpected or invalid fields');
}

function reason(value) {
  if (typeof value !== 'string' || value.trim().length < 3 || value.trim().length > 240) {
    throw invalid('Provide a reason of 3-240 characters');
  }
  return value.trim();
}

function optionalEnum(value, values, name) {
  if (value !== undefined && !values.includes(value)) throw invalid('Invalid ' + name);
  return value;
}

function optionalId(value, name) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !ID.test(value)) throw invalid('Invalid ' + name);
  return value.toLowerCase();
}

function optionalSearch(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) throw invalid('Invalid search');
  return value.trim();
}

function integer(value, fallback, max) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || Number(value) > max) throw invalid('Invalid pagination');
  return Number(value);
}

function page(input) {
  return { page: integer(input.page, 1, 10000), limit: integer(input.limit, 25, 100) };
}

export function ownerListInput(query) {
  fields(query, ['page', 'limit', 'status', 'search']);
  return { ...page(query), status: optionalEnum(query.status, statuses, 'status'), search: optionalSearch(query.search) };
}

export function restaurantListInput(query) {
  fields(query, ['page', 'limit', 'status', 'search', 'ownerId', 'moderation', 'archived']);
  return { ...page(query), status: optionalEnum(query.status, statuses, 'status'),
    search: optionalSearch(query.search), ownerId: optionalId(query.ownerId, 'ownerId'),
    moderation: optionalEnum(query.moderation, ['normal', 'suspended'], 'moderation'),
    archived: optionalEnum(query.archived, ['true', 'false'], 'archived') === 'true' };
}

export function auditListInput(query) {
  fields(query, ['page', 'limit', 'action', 'targetId']);
  return { ...page(query), action: optionalEnum(query.action, AUDIT_ACTIONS, 'action'),
    targetId: optionalId(query.targetId, 'targetId') };
}

export function statusInput(body) {
  fields(body, ['status', 'reason']);
  if (!statuses.includes(body.status)) throw invalid('Status must be active or inactive');
  return { status: body.status, reason: reason(body.reason) };
}

export function moderationInput(body) {
  fields(body, ['suspended', 'reason']);
  if (typeof body.suspended !== 'boolean') throw invalid('suspended must be a boolean');
  return { suspended: body.suspended, reason: reason(body.reason) };
}

export function assignmentInput(body) {
  fields(body, ['planCode', 'days', 'reason']);
  if (!PLAN_CODES.includes(body.planCode)) throw invalid('Invalid plan');
  if (body.planCode === 'free' ? body.days !== undefined :
    (!Number.isInteger(body.days) || body.days < 1 || body.days > 365)) {
    throw invalid('Paid plan duration must be 1-365 days; omit days for free');
  }
  return { planCode: body.planCode, days: body.days, reason: reason(body.reason) };
}
