import { readFileSync } from 'node:fs';

export function readSplit(split) {
  return readFileSync(new URL(`${split}.jsonl`, import.meta.url), 'utf8')
    .trimEnd()
    .split(/\r?\n/u)
    .map((line) => JSON.parse(line));
}

export function toTrainingExample({ id, text, intent, topic, subject, needsContext, needsClarification }) {
  return { id, text, intent, topic, subject, needsContext, needsClarification };
}
