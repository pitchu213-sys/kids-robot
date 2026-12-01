import { decision } from './action_types.js';

export function assessSafety(assessment) {
  const valid = ['ALLOW', 'BLOCK', 'UNKNOWN'].includes(assessment?.status)
    && (assessment.recommendTrustedAdult === undefined || typeof assessment.recommendTrustedAdult === 'boolean');
  const status = valid ? assessment.status : 'UNKNOWN';
  const fallback = valid && assessment.recommendTrustedAdult === true ? 'ENCOURAGE_TRUSTED_ADULT' : 'SAFE_RESPONSE';
  return {
    status,
    response: status === 'ALLOW' ? null : decision(fallback, status, status === 'BLOCK' ? 'SAFETY_BLOCKED' : 'SAFETY_UNVERIFIED'),
  };
}
