export const MODES = Object.freeze(['FREE_CONVERSATION', 'STORY', 'LEARNING', 'GAME']);

const actions = Object.freeze({
  GREET: ['social.greet', 'FRIENDLY'],
  GOODBYE: ['social.goodbye', 'FRIENDLY'],
  PROPOSE_ACTIVITY: ['activity.propose', 'CURIOUS'],
  REQUEST_ACTIVITY_START: ['activity.start.request', 'HAPPY'],
  REQUEST_ACTIVITY_SWITCH: ['activity.switch.request', 'FRIENDLY'],
  STOP_ACTIVITY: ['activity.stop', 'CALM'],
  ACKNOWLEDGE_REFUSAL: ['activity.refusal.acknowledge', 'CALM'],
  ACKNOWLEDGE_POSTPONEMENT: ['activity.postponement.acknowledge', 'CALM'],
  KNOWLEDGE_LOOKUP: ['knowledge.lookup', 'THINKING'],
  ACKNOWLEDGE_INFORMATION: ['information.acknowledge', 'FRIENDLY'],
  PROCESS_CONTEXTUAL_ANSWER: ['context.answer.process', 'NEUTRAL'],
  ACTIVITY_UNAVAILABLE: ['activity.unavailable', 'NEUTRAL'],
  CLARIFY: ['interaction.clarify', 'CURIOUS'],
  SAFE_RESPONSE: ['safety.fallback', 'CALM'],
  ENCOURAGE_TRUSTED_ADULT: ['safety.trusted-adult', 'CALM'],
  NO_ACTION: ['interaction.none', 'NEUTRAL'],
});

export const ACTION_TYPES = Object.freeze(Object.keys(actions));

export function decision(action, safetyStatus, reason, fields = {}) {
  const [responseKey, presentationHint] = actions[action];
  return {
    action, responseKey, topic: 'UNKNOWN', activityId: null, relatedQuestionId: null, relatedQuestionRef: null,
    presentationHint, safetyStatus, reasonCodes: [reason], clarificationRequired: action === 'CLARIFY', ...fields,
  };
}
