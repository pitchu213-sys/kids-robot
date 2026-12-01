import { decision } from './action_types.js';
import { activityRestriction, findActivity, proposalDecision } from './activity_policy.js';
import { sameActivity } from './input_validation.js';

const staleFlags = ['STALE_QUESTION_ID', 'STALE_QUESTION_REF', 'MISSING_QUESTION'];
const invalidEpochEvidence = ['participant-changed', 'language-changed', 'session-expired', 'question-expired', 'stale-question-reference'];

const clarify = (reason) => decision('CLARIFY', 'ALLOW', reason);

function originalQuestion(input) {
  const { contextResolution: context, preTurn, session, languagePack, activeActivity, now } = input;
  if (!preTurn || preTurn.authorizationStatus !== 'FRESH') return null;
  const before = preTurn.session;
  const question = before.pendingQuestion;
  if (!question || session.pendingQuestion !== null || !preTurn.questionRef
      || question.questionRef !== preTurn.questionRef || question.questionRef !== context.relatedQuestionRef
      || question.questionId !== context.relatedQuestionId || question.topic !== context.resolvedTopic
      || question.questionRef.sessionId !== session.sessionId || before.sessionId !== session.sessionId
      || before.participantId !== session.participantId || before.locale !== session.locale || before.mode !== session.mode
      || preTurn.languagePack.id !== languagePack.id || preTurn.languagePack.version !== languagePack.version
      || !sameActivity(before.activeActivity, activeActivity)
      || now >= question.expiresAt || context.evidence.some((code) => invalidEpochEvidence.includes(code))) return null;
  return question;
}

function questionFields(question) {
  return { topic: question.topic, relatedQuestionId: question.questionId, relatedQuestionRef: question.questionRef };
}

function acceptActivity(input, question) {
  const { contextResolution: context, languageAnalysis: language, intentClassification: intent } = input;
  if (question.purpose !== 'ACTIVITY_PROPOSAL' || question.type !== 'YES_NO' || !question.activityId
      || context.resolvedAnswer !== 'AFFIRMATIVE' || context.selectedOptionId !== null || !context.evidence.includes('yes-no-answer')
      || context.ambiguityFlags.length || language.ambiguity || language.negationDetected || language.temporalQualifier !== null
      || language.assertion !== 'AFFIRMATION' || language.subject === 'OTHER' || intent.targetSubject === 'OTHER'
      || intent.intent !== 'ANSWER' || intent.topic !== 'UNKNOWN'
      || !intent.needsContext || intent.needsClarification || !language.originalText.trim() || !language.normalizedText.trim()) {
    return clarify('ACTIVITY_ACCEPTANCE_UNVERIFIED');
  }
  const fields = { ...questionFields(question), activityId: question.activityId };
  const activity = input.catalog.find(({ activityId }) => activityId === question.activityId);
  if (!activity || activity.topic !== question.topic) {
    return decision('ACTIVITY_UNAVAILABLE', 'ALLOW', 'PROPOSED_ACTIVITY_NOT_IN_CATALOG', fields);
  }
  const restriction = activityRestriction(input, activity);
  if (restriction) return decision('ACTIVITY_UNAVAILABLE', 'ALLOW', restriction, fields);
  if (input.activeActivity?.activityId === activity.activityId) {
    return decision('NO_ACTION', 'ALLOW', 'ACTIVITY_ALREADY_ACTIVE', fields);
  }
  return decision(input.activeActivity ? 'REQUEST_ACTIVITY_SWITCH' : 'REQUEST_ACTIVITY_START', 'ALLOW', 'CONFIRMED_ACTIVITY_PROPOSAL', fields);
}

function validContextualAnswer(input, question) {
  const { contextResolution: context, languageAnalysis: language, intentClassification: intent } = input;
  if (context.ambiguityFlags.length || language.ambiguity || !context.resolvedAnswer || !language.normalizedText.trim()) return false;
  if (question.type === 'CHOICE') {
    return !language.negationDetected && intent.targetSubject !== 'OTHER' && context.evidence.includes('exact-option-match')
      && context.resolvedAnswer === language.originalText
      && question.options.some(({ optionId }) => optionId === context.selectedOptionId);
  }
  if (context.selectedOptionId !== null) return false;
  if (question.type === 'OPEN') return context.evidence.includes('open-answer-preserved') && context.resolvedAnswer === language.originalText;
  return intent.intent === 'ANSWER' && context.evidence.includes('yes-no-answer') && intent.targetSubject !== 'OTHER'
    && language.subject !== 'OTHER' && ((context.resolvedAnswer === 'AFFIRMATIVE' && !language.negationDetected && language.assertion === 'AFFIRMATION')
      || (context.resolvedAnswer === 'NEGATIVE' && language.assertion === 'NEGATION'));
}

function decideResolved(input) {
  const { contextResolution: context, languageAnalysis: language, intentClassification: intent } = input;
  const question = originalQuestion(input);
  if (!question) return clarify('QUESTION_AUTHORIZATION_UNVERIFIED');
  if (context.resolvedIntent === 'ACCEPT_ACTIVITY') return acceptActivity(input, question);
  if (context.resolvedIntent === 'ANSWER' && validContextualAnswer(input, question)) {
    return decision('PROCESS_CONTEXTUAL_ANSWER', 'ALLOW', 'VALID_CONTEXTUAL_ANSWER', questionFields(question));
  }
  if (context.selectedOptionId === null && language.subject !== 'OTHER' && intent.targetSubject !== 'OTHER') {
    if (context.resolvedIntent === 'REFUSE' && context.resolvedAnswer === 'NEGATIVE' && question.purpose === 'ACTIVITY_PROPOSAL'
        && !language.ambiguity && context.ambiguityFlags.length === 0
        && ((intent.intent === 'ANSWER' && language.assertion === 'NEGATION' && context.evidence.includes('yes-no-answer'))
          || (intent.intent === 'REFUSE' && intent.targetSubject === 'SELF' && intent.topic === question.topic
            && context.evidence.includes('explicit-proposal-refusal')))) {
      return decision('ACKNOWLEDGE_REFUSAL', 'ALLOW', 'CONTEXTUAL_REFUSAL', questionFields(question));
    }
    if (context.resolvedIntent === 'POSTPONE' && context.resolvedAnswer === 'POSTPONE' && intent.intent === 'POSTPONE'
        && (intent.topic === 'UNKNOWN' || intent.topic === question.topic) && context.evidence.includes('answer-postponed')) {
      return decision('ACKNOWLEDGE_POSTPONEMENT', 'ALLOW', 'CONTEXTUAL_POSTPONEMENT', questionFields(question));
    }
  }
  return clarify('CONTEXTUAL_RESOLUTION_UNVERIFIED');
}

function decideEmptyTurn(input) {
  const { automaticProposalActivityId, automaticProposalHistory, session } = input;
  if (!automaticProposalActivityId) return decision('NO_ACTION', 'ALLOW', 'EMPTY_TURN');
  if (!automaticProposalHistory || automaticProposalHistory.sessionId !== session.sessionId
      || automaticProposalHistory.participantId !== session.participantId) {
    return decision('NO_ACTION', 'ALLOW', 'PROPOSAL_HISTORY_UNVERIFIED');
  }
  if (automaticProposalHistory.declinedOrDeferredActivityIds.includes(automaticProposalActivityId)) {
    return decision('NO_ACTION', 'ALLOW', 'PROPOSAL_SUPPRESSED');
  }
  const activity = input.catalog.find(({ activityId }) => activityId === automaticProposalActivityId);
  return activity ? proposalDecision(input, activity, true) : decision('ACTIVITY_UNAVAILABLE', 'ALLOW', 'ACTIVITY_NOT_IN_CATALOG');
}

export function decideByPolicy(input) {
  const { contextResolution: context, languageAnalysis: language, intentClassification: intent } = input;
  const empty = !language.originalText.trim() && !language.normalizedText.trim() && intent.intent === 'UNKNOWN'
    && language.assertion === 'UNKNOWN' && !language.ambiguity && !language.negationDetected
    && language.temporalQualifier === null && context.ambiguityFlags.length === 0;
  if (context.ambiguityFlags.some((flag) => staleFlags.includes(flag))) return clarify('UNRESOLVED_CONTEXT');
  if (context.resolutionStatus === 'UNRESOLVED') {
    if (empty && input.session.pendingQuestion && context.relatedQuestionRef === input.session.pendingQuestion.questionRef) {
      return decision('NO_ACTION', 'ALLOW', 'PROMPT_ALREADY_PENDING');
    }
    return clarify('UNRESOLVED_CONTEXT');
  }
  if (context.resolutionStatus === 'RESOLVED') return decideResolved(input);
  if (context.resolvedIntent !== intent.intent || context.resolvedTopic !== intent.topic || context.relatedQuestionId !== null
      || context.resolvedAnswer !== null || context.selectedOptionId !== null) return clarify('CONFLICTING_STANDALONE_SIGNALS');
  if (empty) return decideEmptyTurn(input);
  if (intent.needsClarification || intent.needsContext) return clarify('INTENT_REQUIRES_CONTEXT');
  const fields = { topic: intent.topic };
  const ambiguous = language.ambiguity || context.ambiguityFlags.length > 0;
  switch (intent.intent) {
    case 'GREETING':
      if (!ambiguous) return decision('GREET', 'ALLOW', 'RECOGNIZED_GREETING', fields);
      break;
    case 'GOODBYE':
      if (!ambiguous) return decision('GOODBYE', 'ALLOW', 'RECOGNIZED_GOODBYE', fields);
      break;
    case 'REQUEST_ACTIVITY': {
      if (ambiguous || language.negationDetected || language.temporalQualifier !== null || language.subject === 'OTHER'
          || intent.targetSubject !== 'SELF' || !['AFFIRMATION', 'UNKNOWN'].includes(language.assertion) || intent.topic === 'UNKNOWN') break;
      const activity = findActivity(input, intent.topic);
      if (activity) return proposalDecision(input, activity);
      return input.catalog.some(({ topic }) => topic === intent.topic) ? clarify('ACTIVITY_TARGET_UNVERIFIED')
        : decision('ACTIVITY_UNAVAILABLE', 'ALLOW', 'NO_ACTIVITY_FOR_TOPIC', fields);
    }
    case 'REFUSE':
      if (!ambiguous && language.subject !== 'OTHER' && intent.targetSubject === 'SELF') {
        return decision('ACKNOWLEDGE_REFUSAL', 'ALLOW', 'EXPLICIT_SELF_REFUSAL', fields);
      }
      break;
    case 'POSTPONE':
      if (language.subject !== 'OTHER' && intent.targetSubject === 'SELF' && intent.topic !== 'UNKNOWN'
          && (!ambiguous || (language.assertion === 'MIXED' && language.temporalQualifier === 'NOT_NOW'))) {
        return decision('ACKNOWLEDGE_POSTPONEMENT', 'ALLOW', 'EXPLICIT_POSTPONEMENT', fields);
      }
      break;
    case 'ASK_QUESTION':
      if (intent.topic === 'GENERAL_KNOWLEDGE') {
        if (!input.parentalRestrictions.knowledgeAllowed) return decision('SAFE_RESPONSE', 'ALLOW', 'PARENTAL_KNOWLEDGE_RESTRICTION');
        if (!ambiguous || (intent.source === 'RULE' && language.assertion === 'UNKNOWN' && !language.negationDetected
            && context.ambiguityFlags.every((flag) => flag === 'LANGUAGE_AMBIGUITY'))) {
          return decision('KNOWLEDGE_LOOKUP', 'ALLOW', 'APPROVED_KNOWLEDGE_LOOKUP', fields);
        }
      }
      break;
    case 'SHARE_INFORMATION':
      if (!ambiguous) return decision('ACKNOWLEDGE_INFORMATION', 'ALLOW', 'RECOGNIZED_INFORMATION', fields);
      break;
  }
  return clarify('NO_VERIFIED_DECISION');
}
