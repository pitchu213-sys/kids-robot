import { normalizeTunisian } from '../language/index.js';
import { trainingExamples } from './training_examples.js';

const byText = new Map();
for (const example of trainingExamples) {
  const { normalizedText } = normalizeTunisian(example.text);
  if (!byText.has(normalizedText)) byText.set(normalizedText, example);
}

export function findTrainingExample(normalizedText) {
  return byText.get(normalizedText);
}
