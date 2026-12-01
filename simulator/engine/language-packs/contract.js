export const ADAPTER_METHODS = Object.freeze(['normalizeText', 'analyze', 'matchesOption']);
const textSignals = ['intent', 'topic', 'targetSubject', 'normalizedText', 'assertion', 'subject'];
const booleanSignals = ['needsContext', 'needsClarification', 'negationDetected', 'ambiguity', 'isStop'];
const answerKinds = new Set([null, 'AFFIRMATIVE', 'NEGATIVE', 'UNKNOWN', 'UNCERTAIN', 'POSTPONE']);

export function validateAdapter(adapter) {
  for (const method of ADAPTER_METHODS) {
    if (typeof adapter?.[method] !== 'function') throw new TypeError(`Language adapter requires ${method}()`);
  }
  return adapter;
}

export function validatePackAnalysis(analysis) {
  const { languageAnalysis, intentClassification, signals } = analysis ?? {};
  if (!languageAnalysis || typeof languageAnalysis !== 'object'
      || !intentClassification || typeof intentClassification !== 'object'
      || !signals || textSignals.some((key) => typeof signals[key] !== 'string')
      || booleanSignals.some((key) => typeof signals[key] !== 'boolean')
      || !answerKinds.has(signals.answerKind)
      || (signals.temporalQualifier !== null && typeof signals.temporalQualifier !== 'string')) {
    throw new TypeError('Language pack returned an invalid analysis');
  }
  return analysis;
}
