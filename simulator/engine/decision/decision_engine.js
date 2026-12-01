import { decision } from './action_types.js';
import { decideByPolicy } from './decision_policy.js';
import { validAnalysis, validOperationalInput } from './input_validation.js';
import { assessSafety } from './safety_gate.js';

function isDirectStop({ languageAnalysis: language, intentClassification: intent, contextResolution: context }) {
  return context.resolutionStatus === 'RESOLVED' && context.resolvedIntent === 'STOP'
    && context.resolvedTopic === 'UNKNOWN' && context.resolvedAnswer === null && context.selectedOptionId === null
    && context.relatedQuestionId === null && context.ambiguityFlags.length === 0 && context.evidence.includes('explicit-stop')
    && (intent.intent === 'STOP' || intent.intent === 'UNKNOWN')
    && Boolean(language.normalizedText.trim());
}

export function decideInteraction(input) {
  const analysisValid = validAnalysis(input);
  if (analysisValid && isDirectStop(input)) return decision('STOP_ACTIVITY', 'NOT_REQUIRED', 'DIRECT_STOP');

  const safety = assessSafety(input?.safetyAssessment);
  if (safety.response) return safety.response;
  if (!analysisValid || !validOperationalInput(input)) return decision('SAFE_RESPONSE', safety.status, 'INVALID_INPUT');
  if (!input.parentalRestrictions.interactionAllowed) return decision('SAFE_RESPONSE', safety.status, 'PARENTAL_INTERACTION_RESTRICTION');
  return decideByPolicy(input);
}
