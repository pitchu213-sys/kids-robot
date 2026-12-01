import { classifyIntent } from '../../simulator/engine/intent/index.js';
import { readSplit } from './records.mjs';

function evaluate(split) {
  const rows = readSplit(split);
  let classified = 0;
  let correctIntent = 0;
  let correctIntentAndTopic = 0;
  const errors = [];
  for (const row of rows) {
    const { intent, topic, source } = classifyIntent(row.text);
    if (intent !== 'UNKNOWN') {
      classified++;
      if (intent === row.intent) {
        correctIntent++;
        if (topic === row.topic) correctIntentAndTopic++;
      }
    }
    if (intent !== row.intent || topic !== row.topic) {
      errors.push({ id: row.id, text: row.text, expected: [row.intent, row.topic], predicted: [intent, topic], source });
    }
  }
  return {
    split,
    total: rows.length,
    classified,
    correctIntent,
    correctIntentAndTopic,
    coverage: classified / rows.length,
    intentAccuracyAmongClassified: classified ? correctIntent / classified : null,
    intentAndTopicAccuracyAmongClassified: classified ? correctIntentAndTopic / classified : null,
    abstentionRate: (rows.length - classified) / rows.length,
    errors,
  };
}

for (const split of ['dev', 'test']) {
  console.log(JSON.stringify(evaluate(split), null, 2));
}
