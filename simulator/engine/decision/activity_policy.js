import { decision } from './action_types.js';

export function findActivity(input, topic) {
  if (input.activityCandidateId !== undefined) {
    return input.catalog.find((activity) => activity.activityId === input.activityCandidateId && activity.topic === topic);
  }
  const matches = input.catalog.filter((activity) => activity.topic === topic);
  return matches.length === 1 ? matches[0] : undefined;
}

export function activityRestriction(input, activity) {
  if (input.parentalRestrictions.blockedActivityIds.includes(activity.activityId)
      || input.parentalRestrictions.blockedModes.includes(activity.mode)) return 'ACTIVITY_PARENTAL_RESTRICTION';
  if (activity.availability !== 'AVAILABLE') return 'CONTENT_UNAVAILABLE';
  const entitlement = Object.hasOwn(input.entitlements, activity.activityId) ? input.entitlements[activity.activityId] : 'UNKNOWN';
  if (entitlement === 'LOCKED') return 'CONTENT_LOCKED';
  if (entitlement !== 'UNLOCKED') return 'ENTITLEMENT_UNVERIFIED';
  return null;
}

export function alreadyDeclinedOrDeferred(session, activity) {
  return [...session.declinedActivities, ...session.deferredActivities]
    .some(({ activityId, topic }) => activityId === activity.activityId || (activityId === null && topic === activity.topic));
}

export function proposalDecision(input, activity, automatic = false) {
  const fields = { activityId: activity.activityId, topic: activity.topic };
  const restriction = activityRestriction(input, activity);
  if (restriction) return decision('ACTIVITY_UNAVAILABLE', 'ALLOW', restriction, fields);
  if (input.activeActivity?.activityId === activity.activityId) {
    return decision('NO_ACTION', 'ALLOW', 'ACTIVITY_ALREADY_ACTIVE', fields);
  }
  if (automatic && (input.activeActivity || alreadyDeclinedOrDeferred(input.session, activity))) {
    return decision('NO_ACTION', 'ALLOW', input.activeActivity ? 'ACTIVE_ACTIVITY_PRESERVED' : 'PROPOSAL_SUPPRESSED', fields);
  }
  const pending = input.session.pendingQuestion;
  if (pending && (automatic || (pending.purpose === 'ACTIVITY_PROPOSAL'
      && (pending.activityId === activity.activityId || (pending.activityId === null && pending.topic === activity.topic))))) {
    return decision('NO_ACTION', 'ALLOW', 'PROMPT_ALREADY_PENDING', fields);
  }
  return decision('PROPOSE_ACTIVITY', 'ALLOW', automatic ? 'HOST_PROPOSAL_CANDIDATE' : 'EXPLICIT_ACTIVITY_REQUEST', fields);
}
