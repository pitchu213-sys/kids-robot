import { normalizeTunisian } from '../language/index.js';
import { classifyIntent } from '../intent/index.js';

function withoutStatementPunctuation(text) {
  return text.replace(/(?: [!.])+$/u, '');
}

function normalizeText(text) {
  return normalizeTunisian(text).normalizedText;
}

function analyze(text) {
  const intentClassification = classifyIntent(text);
  const {
    originalText, normalizedText, assertion, negationDetected, subject, temporalQualifier, ambiguity, matchedRules,
    intent, topic, targetSubject, needsContext, needsClarification,
  } = intentClassification;
  const languageAnalysis = {
    originalText, normalizedText, assertion, negationDetected, subject, temporalQualifier, ambiguity, matchedRules,
  };
  const phrase = withoutStatementPunctuation(normalizedText);
  const isStop = intent === 'STOP'
    || /^(?:(?:براكة|اسكت)(?: ,)? يا روبي|وقف الحكاية)$/u.test(phrase);
  let answerKind = null;
  if (!isStop && subject !== 'OTHER' && targetSubject !== 'OTHER') {
    if (intent === 'POSTPONE') {
      answerKind = 'POSTPONE';
    } else if (!ambiguity && (intent === 'ANSWER' || intent === 'UNKNOWN')) {
      if (assertion === 'UNKNOWN_ANSWER') answerKind = 'UNKNOWN';
      else if (assertion === 'UNCERTAINTY') answerKind = 'UNCERTAIN';
      else if (intent === 'ANSWER' && assertion === 'NEGATION') answerKind = 'NEGATIVE';
      else if (intent === 'ANSWER' && (assertion === 'AFFIRMATION' || /^(?:اجل|طبعا)$/u.test(phrase))) {
        answerKind = 'AFFIRMATIVE';
      }
    }
  }
  return {
    languageAnalysis,
    intentClassification,
    signals: {
      intent, topic, targetSubject, needsContext, needsClarification, answerKind, isStop,
      normalizedText, negationDetected, ambiguity,
    },
  };
}

export const tunisianAdapter = Object.freeze({
  normalizeText,
  analyze,
  matchesOption(normalizedInput, alias) {
    return withoutStatementPunctuation(normalizedInput) === withoutStatementPunctuation(normalizeText(alias));
  },
});

export function validateAdapter(adapter) {
  for (const method of ['normalizeText', 'analyze', 'matchesOption']) {
    if (typeof adapter?.[method] !== 'function') throw new TypeError(`Language adapter requires ${method}()`);
  }
  return adapter;
}
