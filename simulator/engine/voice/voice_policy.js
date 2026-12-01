import { PRESENTATION_HINTS, RESPONSE_CATALOG, SAFETY_STATUSES, TOPICS } from './response_catalog.js';

const safetyActions = new Set(['SAFE_RESPONSE', 'ENCOURAGE_TRUSTED_ADULT']);
const activityActions = new Set(['PROPOSE_ACTIVITY', 'REQUEST_ACTIVITY_START', 'REQUEST_ACTIVITY_SWITCH']);

export const DEFAULT_VOICE_POLICY = Object.freeze({ maxClips: 3, recentHistoryLimit: 6 });
export const CLIP_ROLES = Object.freeze(['COMPLETE_RESPONSE', 'REACTION', 'RESPONSE', 'FOLLOW_UP', 'SAFETY', 'CLARIFICATION']);
export const APPROVAL_STATUSES = Object.freeze(['NEEDS_RECORDING', 'NEEDS_REVIEW', 'APPROVED']);

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isText = (value) => typeof value === 'string' && Boolean(value.trim());
export const isId = (value) => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]*$/u.test(value);
export const isList = (value, predicate) => Array.isArray(value) && Array.from(value).every(predicate);
export const isLocalAudioPath = (value) => typeof value === 'string'
  && /^audio\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:mp3|wav|ogg|opus|m4a|flac)$/u.test(value)
  && value.split('/').every((part) => !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu.test(part));

export function isSafetyAction(action) {
  return safetyActions.has(action);
}

export function validDecision(value) {
  return isObject(value) && typeof value.action === 'string' && Object.hasOwn(RESPONSE_CATALOG, value.action)
    && value.responseKey === RESPONSE_CATALOG[value.action].responseKey
    && TOPICS.includes(value.topic) && (value.activityId === null || isText(value.activityId))
    && (!activityActions.has(value.action) || (value.activityId !== null && value.topic !== 'UNKNOWN'))
    && PRESENTATION_HINTS.includes(value.presentationHint) && SAFETY_STATUSES.includes(value.safetyStatus)
    && isList(value.reasonCodes, isText) && value.reasonCodes.length > 0;
}

export function permitsDecision(decision) {
  const { action, safetyStatus } = decision;
  if (action === 'STOP_ACTIVITY') return safetyStatus === 'NOT_REQUIRED';
  if (safetyStatus === 'NOT_REQUIRED') return false;
  if (safetyStatus === 'BLOCK' || safetyStatus === 'UNKNOWN') return isSafetyAction(action);
  return action !== 'ENCOURAGE_TRUSTED_ADULT';
}

export function normalizeVoicePolicy(value = {}) {
  if (!isObject(value) || Object.keys(value).some((key) => !Object.hasOwn(DEFAULT_VOICE_POLICY, key))) return null;
  const policy = { ...DEFAULT_VOICE_POLICY, ...value };
  return Number.isSafeInteger(policy.maxClips) && policy.maxClips >= 1
    && Number.isSafeInteger(policy.recentHistoryLimit) && policy.recentHistoryLimit >= 0 ? policy : null;
}

export function matchesContext(selector, decision) {
  return Object.entries(selector).every(([key, value]) => key === 'reasonCode' ? decision.reasonCodes.includes(value) : decision[key] === value);
}
