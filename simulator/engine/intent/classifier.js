import { analyzeText } from '../language/index.js';
import { findTrainingExample } from './dataset.js';
import { matchRule } from './intent_rules.js';

export function classifyIntent(text) {
  const analysis = analyzeText(text);
  const rule = matchRule(analysis);
  if (rule) {
    const { id, ...classification } = rule;
    return { ...analysis, ...classification, evidence: [id, ...analysis.matchedRules], source: 'RULE' };
  }

  const example = findTrainingExample(analysis.normalizedText);
  // Exact examples cannot bypass the language engine's scope and polarity evidence.
  if (example && !analysis.ambiguity && !analysis.negationDetected
      && (analysis.subject === 'UNKNOWN' || example.subject === analysis.subject)
      && (example.intent !== 'REQUEST_ACTIVITY'
        || (analysis.temporalQualifier === null
          && (analysis.assertion === 'AFFIRMATION' || analysis.assertion === 'UNKNOWN')))) {
    return {
      ...analysis,
      intent: example.intent,
      topic: example.topic,
      targetSubject: example.subject,
      needsContext: example.needsContext,
      needsClarification: example.needsClarification,
      evidence: [example.id, ...analysis.matchedRules],
      source: 'EXAMPLE',
    };
  }

  return {
    ...analysis,
    intent: 'UNKNOWN',
    topic: 'UNKNOWN',
    targetSubject: analysis.subject,
    needsContext: false,
    needsClarification: Boolean(analysis.normalizedText),
    evidence: analysis.matchedRules,
    source: 'NONE',
  };
}
