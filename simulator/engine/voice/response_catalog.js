import { TOPICS } from '../intent/taxonomy.js';

const responses = {
  GREET: ['social.greet', 'GREETING'],
  GOODBYE: ['social.goodbye', 'FAREWELL'],
  PROPOSE_ACTIVITY: ['activity.propose', 'ACTIVITY_PROPOSAL'],
  REQUEST_ACTIVITY_START: ['activity.start.request', 'START_REQUEST_ACKNOWLEDGEMENT'],
  REQUEST_ACTIVITY_SWITCH: ['activity.switch.request', 'SWITCH_REQUEST_ACKNOWLEDGEMENT'],
  STOP_ACTIVITY: ['activity.stop', 'STOP_ACKNOWLEDGEMENT'],
  ACKNOWLEDGE_REFUSAL: ['activity.refusal.acknowledge', 'REFUSAL_ACKNOWLEDGEMENT'],
  ACKNOWLEDGE_POSTPONEMENT: ['activity.postponement.acknowledge', 'POSTPONEMENT_ACKNOWLEDGEMENT'],
  KNOWLEDGE_LOOKUP: ['knowledge.lookup', 'LOOKUP_ACKNOWLEDGEMENT'],
  ACKNOWLEDGE_INFORMATION: ['information.acknowledge', 'INFORMATION_ACKNOWLEDGEMENT'],
  PROCESS_CONTEXTUAL_ANSWER: ['context.answer.process', 'UNGRADED_ANSWER_ACKNOWLEDGEMENT'],
  ACTIVITY_UNAVAILABLE: ['activity.unavailable', 'UNAVAILABLE_ACKNOWLEDGEMENT'],
  CLARIFY: ['interaction.clarify', 'CLARIFICATION'],
  SAFE_RESPONSE: ['safety.fallback', 'SAFE_FALLBACK'],
  ENCOURAGE_TRUSTED_ADULT: ['safety.trusted-adult', 'TRUSTED_ADULT_GUIDANCE'],
  NO_ACTION: ['interaction.none', 'SILENCE'],
};

export const RESPONSE_CATALOG = Object.freeze(Object.fromEntries(Object.entries(responses)
  .map(([action, [responseKey, purpose]]) => [action, Object.freeze({ responseKey, purpose })])));
export const RESPONSE_KEYS = Object.freeze(Object.values(RESPONSE_CATALOG).map(({ responseKey }) => responseKey));
export const PRESENTATION_HINTS = Object.freeze(['FRIENDLY', 'HAPPY', 'CURIOUS', 'CALM', 'THINKING', 'NEUTRAL']);
export const SAFETY_STATUSES = Object.freeze(['ALLOW', 'BLOCK', 'UNKNOWN', 'NOT_REQUIRED']);
export { TOPICS };
