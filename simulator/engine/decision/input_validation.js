import { INTENTS, TOPICS } from '../intent/taxonomy.js';
import { validateManifest } from '../language-packs/manifest.js';
import { MODES } from './action_types.js';

const assertions = ['AFFIRMATION', 'NEGATION', 'REFUSAL', 'UNCERTAINTY', 'UNKNOWN_ANSWER', 'POSTPONEMENT', 'MIXED', 'UNKNOWN'];
const subjects = ['SELF', 'OTHER', 'UNKNOWN'];
const questionTypes = ['YES_NO', 'CHOICE', 'OPEN'];
const resolutionIntents = [...INTENTS, 'ACCEPT_ACTIVITY'];
const ambiguityFlags = ['LANGUAGE_AMBIGUITY', 'MISSING_QUESTION', 'CONFLICTING_POLARITY', 'CLARIFICATION_REQUIRED',
  'OPTION_REQUIRED', 'AMBIGUOUS_OPTION', 'UNRESOLVED_ACTIVITY_REQUEST', 'STALE_QUESTION_REF', 'STALE_QUESTION_ID'];
const languageFields = ['originalText', 'normalizedText', 'assertion', 'negationDetected', 'subject', 'temporalQualifier', 'ambiguity'];
const intentFields = ['intent', 'topic', 'targetSubject', 'needsContext', 'needsClarification', 'source'];

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = (value) => typeof value === 'string' && Boolean(value.trim());
const boolean = (value) => typeof value === 'boolean';
const time = (value) => Number.isSafeInteger(value) && value >= 0;
const list = (value, predicate) => Array.isArray(value) && Array.from(value).every(predicate);
const optionalId = (value) => value === null || string(value);

function validLanguage(value) {
  return object(value) && typeof value.originalText === 'string' && typeof value.normalizedText === 'string'
    && assertions.includes(value.assertion) && subjects.includes(value.subject)
    && [null, 'NOT_NOW'].includes(value.temporalQualifier)
    && boolean(value.negationDetected) && boolean(value.ambiguity) && list(value.matchedRules, string);
}

function validIntent(value) {
  return object(value) && INTENTS.includes(value.intent) && TOPICS.includes(value.topic)
    && subjects.includes(value.targetSubject) && boolean(value.needsContext) && boolean(value.needsClarification)
    && ['RULE', 'EXAMPLE', 'NONE'].includes(value.source) && list(value.evidence, string)
    && (value.intent === 'UNKNOWN' || value.source !== 'NONE');
}

function sameList(first, second) {
  return first.length === second.length && first.every((value, index) => value === second[index]);
}

function validRef(value) {
  return object(value) && string(value.sessionId) && string(value.questionId) && time(value.epoch) && value.epoch > 0;
}

export function validAnalysis(input) {
  const { languageAnalysis: language, intentClassification: intent, contextResolution: context } = input ?? {};
  return validLanguage(language) && validIntent(intent) && object(context)
    && validLanguage(context.languageAnalysis) && validIntent(context.intentClassification)
    && languageFields.every((key) => language[key] === context.languageAnalysis[key]
      && (!Object.hasOwn(intent, key) || intent[key] === language[key])
      && (!Object.hasOwn(context.intentClassification, key) || context.intentClassification[key] === language[key]))
    && sameList(language.matchedRules, context.languageAnalysis.matchedRules)
    && (!Object.hasOwn(intent, 'matchedRules') || (list(intent.matchedRules, string) && sameList(intent.matchedRules, language.matchedRules)))
    && (!Object.hasOwn(context.intentClassification, 'matchedRules')
      || (list(context.intentClassification.matchedRules, string) && sameList(context.intentClassification.matchedRules, language.matchedRules)))
    && intentFields.every((key) => intent[key] === context.intentClassification[key])
    && sameList(intent.evidence, context.intentClassification.evidence)
    && ['RESOLVED', 'UNRESOLVED', 'NOT_APPLICABLE'].includes(context.resolutionStatus)
    && resolutionIntents.includes(context.resolvedIntent) && TOPICS.includes(context.resolvedTopic)
    && (context.resolvedAnswer === null || typeof context.resolvedAnswer === 'string')
    && optionalId(context.selectedOptionId) && optionalId(context.relatedQuestionId)
    && (context.relatedQuestionId === null ? context.relatedQuestionRef === null
      : validRef(context.relatedQuestionRef) && context.relatedQuestionRef.questionId === context.relatedQuestionId)
    && list(context.evidence, string) && list(context.ambiguityFlags, (flag) => ambiguityFlags.includes(flag));
}

function validActivity(activity) {
  return object(activity) && string(activity.activityId) && TOPICS.includes(activity.topic) && activity.topic !== 'UNKNOWN';
}

function validPrompt(question) {
  return object(question) && validRef(question.questionRef) && question.questionId === question.questionRef.questionId
    && questionTypes.includes(question.type) && TOPICS.includes(question.topic) && string(question.purpose)
    && optionalId(question.activityId) && time(question.createdAt) && time(question.expiresAt) && question.expiresAt > question.createdAt
    && list(question.options, (option) => object(option) && string(option.optionId)
      && list(option.aliases, string) && option.aliases.length > 0)
    && new Set(question.options.map(({ optionId }) => optionId)).size === question.options.length
    && (question.type === 'CHOICE' ? question.options.length >= 2 : question.options.length === 0)
    && (question.purpose !== 'ACTIVITY_PROPOSAL' || (question.type === 'YES_NO' && question.topic !== 'UNKNOWN'));
}

function validHistory(entry) {
  return object(entry) && optionalId(entry.activityId) && TOPICS.includes(entry.topic) && string(entry.questionId) && time(entry.at);
}

function validSession(session) {
  return object(session) && string(session.sessionId) && string(session.participantId) && string(session.locale)
    && MODES.includes(session.mode) && TOPICS.includes(session.currentTopic) && time(session.updatedAt)
    && (session.lastIntent === null || resolutionIntents.includes(session.lastIntent))
    && (session.activeActivity === null || validActivity(session.activeActivity))
    && (session.pendingQuestion === null || (validPrompt(session.pendingQuestion)
      && session.pendingQuestion.questionRef.sessionId === session.sessionId
      && session.pendingQuestion.createdAt <= session.updatedAt))
    && list(session.declinedActivities, validHistory) && list(session.deferredActivities, validHistory)
    && list(session.recentTurns, (turn) => object(turn) && ['HOST', 'PARTICIPANT'].includes(turn.role)
      && typeof turn.text === 'string' && time(turn.at));
}

function validPack(pack, locale) {
  if (!object(pack) || pack.locale !== locale) return false;
  try {
    return validateManifest(pack).locale === locale;
  } catch {
    return false;
  }
}

export function sameActivity(first, second) {
  return first === second || (first !== null && second !== null
    && first.activityId === second.activityId && first.topic === second.topic);
}

export function validOperationalInput(input) {
  const {
    session, contextResolution, languagePack, preTurn, activeActivity, now, catalog,
    entitlements, parentalRestrictions, activityCandidateId, automaticProposalActivityId, automaticProposalHistory,
  } = input;
  return time(now) && validSession(session) && contextResolution.session === session && session.updatedAt <= now
    && validPack(languagePack, session.locale)
    && (preTurn === null || (object(preTurn) && validSession(preTurn.session) && preTurn.session.updatedAt <= session.updatedAt
      && validPack(preTurn.languagePack, preTurn.session.locale)
      && (preTurn.questionRef === null || validRef(preTurn.questionRef))
      && ['FRESH', 'CONSUMED', 'UNKNOWN'].includes(preTurn.authorizationStatus)))
    && (activeActivity === null || validActivity(activeActivity)) && sameActivity(activeActivity, session.activeActivity)
    && list(catalog, (entry) => validActivity(entry) && MODES.includes(entry.mode)
      && ['AVAILABLE', 'UNAVAILABLE'].includes(entry.availability))
    && new Set(catalog.map(({ activityId }) => activityId)).size === catalog.length
    && object(entitlements) && Object.entries(entitlements).every(([id, status]) => string(id)
      && ['UNLOCKED', 'LOCKED', 'UNKNOWN'].includes(status))
    && object(parentalRestrictions) && boolean(parentalRestrictions.interactionAllowed)
    && boolean(parentalRestrictions.knowledgeAllowed)
    && list(parentalRestrictions.blockedActivityIds, string) && list(parentalRestrictions.blockedModes, (mode) => MODES.includes(mode))
    && (activityCandidateId === undefined || string(activityCandidateId))
    && (automaticProposalActivityId === undefined || string(automaticProposalActivityId))
    && (automaticProposalHistory === undefined || (object(automaticProposalHistory)
      && string(automaticProposalHistory.sessionId) && string(automaticProposalHistory.participantId)
      && list(automaticProposalHistory.declinedOrDeferredActivityIds, string)));
}
