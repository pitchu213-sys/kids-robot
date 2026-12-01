import { writeFileSync } from 'node:fs';
import { readSplit, toTrainingExample } from './records.mjs';

const lines = readSplit('train').map((row) => `  ${JSON.stringify(toTrainingExample(row))},`);
const generated = [
  '// Generated from datasets/tunisian-intents/train.jsonl. Run sync-training-examples.mjs after edits.',
  'export const trainingExamples = [',
  ...lines,
  '];',
  '',
].join('\n');
writeFileSync(new URL('../../simulator/engine/intent/training_examples.js', import.meta.url), generated);
