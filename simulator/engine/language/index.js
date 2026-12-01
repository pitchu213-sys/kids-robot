import { normalizeTunisian } from './normalizer.js';
import { analyzeAssertion, analyzeNormalizedAssertion } from './negation.js';

export { normalizeTunisian, analyzeAssertion };

export function analyzeText(text) {
  const normalized = normalizeTunisian(text);
  return { ...normalized, ...analyzeNormalizedAssertion(normalized.normalizedText) };
}
