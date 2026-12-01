import assert from 'node:assert/strict';
import test from 'node:test';
import { readSplit, toTrainingExample } from '../../../datasets/tunisian-intents/records.mjs';
import { analyzeText, normalizeTunisian } from '../language/index.js';
import { classifyIntent, INTENTS, TOPICS } from './index.js';
import { findTrainingExample } from './dataset.js';
import { trainingExamples } from './training_examples.js';

const cases = [
  ['نحب نلعب', 'REQUEST_ACTIVITY', 'PLAY', 'SELF', false, false, 'RULE'],
  ['مانحبش نلعب', 'REFUSE', 'PLAY', 'SELF', false, false, 'RULE'],
  ['صاحبي ما يحبش يلعب', 'SHARE_INFORMATION', 'PLAY', 'OTHER', false, false, 'RULE'],
  ['نحب نلعب أما موش توة', 'POSTPONE', 'PLAY', 'SELF', false, false, 'RULE'],
  ['ما قلتش إني حزين', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['نحب نسمع حكاية', 'REQUEST_ACTIVITY', 'STORY', 'SELF', false, false, 'RULE'],
  ['مانحبش نسمع حكاية', 'REFUSE', 'STORY', 'SELF', false, false, 'RULE'],
  ['علاش السماء زرقاء', 'ASK_QUESTION', 'GENERAL_KNOWLEDGE', 'UNKNOWN', false, false, 'RULE'],
  ['إي', 'ANSWER', 'UNKNOWN', 'UNKNOWN', true, false, 'RULE'],
  ['لا', 'ANSWER', 'UNKNOWN', 'UNKNOWN', true, false, 'RULE'],
  ['براكة', 'STOP', 'UNKNOWN', 'OTHER', false, false, 'RULE'],
  ['توة لا', 'POSTPONE', 'UNKNOWN', 'UNKNOWN', true, false, 'RULE'],
  ['ما نحب ش نلعب', 'REFUSE', 'PLAY', 'SELF'],
  ['ما نحب ش نسمع حكاية', 'REFUSE', 'STORY', 'SELF'],
  ['أنا مانحبش نسمع حكاية', 'REFUSE', 'STORY', 'SELF'],
  ['لا أريد سماع قصة', 'REFUSE', 'STORY', 'SELF'],
  ['لا أريد تعلم الحساب', 'REFUSE', 'LEARNING', 'SELF'],
  ['لا أريد اللعب', 'REFUSE', 'PLAY', 'SELF'],
  ['ما نحبش', 'REFUSE', 'UNKNOWN', 'SELF', true],
  ['ما نحبش ناكل', 'REFUSE', 'UNKNOWN', 'SELF', true],
  ['هو لا يريد اللعب', 'SHARE_INFORMATION', 'PLAY', 'OTHER'],
  ['صاحبتي ما تحبش تلعب', 'SHARE_INFORMATION', 'PLAY', 'OTHER'],
  ['ما تحبش تلعب', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['هو مانحبش نلعب', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['هو ما يحبش يحكي', 'SHARE_INFORMATION', 'UNKNOWN', 'OTHER'],
  ['أنا موش حزين', 'SHARE_INFORMATION', 'UNKNOWN', 'SELF'],
  ['هو ليس سعيد', 'SHARE_INFORMATION', 'UNKNOWN', 'OTHER'],
  ['هو قال: «أنا موش حزين»', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['قال براكة', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['«براكة»', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['براكة؟', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['براكة!', 'STOP', 'UNKNOWN', 'OTHER'],
  ['توقّف عن الكلام!', 'STOP', 'UNKNOWN', 'OTHER'],
  ['وقف توة', 'STOP', 'UNKNOWN', 'OTHER'],
  ['يكفي', 'STOP', 'UNKNOWN', 'OTHER'],
  ['حبس اللعب', 'STOP', 'UNKNOWN', 'OTHER'],
  ['ما عادش تحكي', 'STOP', 'UNKNOWN', 'OTHER'],
  ['كف عن الكلام', 'STOP', 'UNKNOWN', 'OTHER'],
  ['برّة اسكت', 'STOP', 'UNKNOWN', 'OTHER'],
  ['بالله وقف', 'STOP', 'UNKNOWN', 'OTHER'],
  ['لو سمحت توقفي عن الغناء', 'STOP', 'UNKNOWN', 'OTHER'],
  ['ما توقفش', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['لا تتوقف', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['نحب نلعب؟', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['نحب نلعب إذا صاحبي يجي', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['نحب نسمع حكاية ولا نلعب', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['مانحبش نلعب، نحب نسمع حكاية', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['يمكن نلعب', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['نحب نلعب بعد الغداء', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['لا أريد اللعب، أريد سماع قصة', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['مش توة', 'POSTPONE', 'UNKNOWN', 'UNKNOWN', true],
  ['موش تَوّا!', 'POSTPONE', 'UNKNOWN', 'UNKNOWN', true],
  ['أريد اللعب ولكن ليس الآن', 'POSTPONE', 'PLAY', 'SELF'],
  ['نحب نسمع حكاية أما مش توة', 'POSTPONE', 'STORY', 'SELF'],
  ['لا، توة', 'POSTPONE', 'UNKNOWN', 'UNKNOWN', true],
  ['صباح الخير!', 'GREETING', 'SOCIAL', 'UNKNOWN'],
  ['صباح الورد', 'GREETING', 'SOCIAL', 'UNKNOWN', false, false, 'EXAMPLE'],
  ['أهلا يا روبي', 'GREETING', 'SOCIAL', 'UNKNOWN'],
  ['السلام عليكم', 'GREETING', 'SOCIAL', 'UNKNOWN'],
  ['كيف حالك؟', 'ASK_QUESTION', 'SOCIAL', 'UNKNOWN'],
  ['وين روبي؟', 'ASK_QUESTION', 'OTHER', 'UNKNOWN'],
  ['ما هو القمر؟', 'ASK_QUESTION', 'GENERAL_KNOWLEDGE', 'UNKNOWN'],
  ['علاش لون السما أزرق', 'ASK_QUESTION', 'GENERAL_KNOWLEDGE', 'UNKNOWN', false, false, 'EXAMPLE'],
  ['بالسلامة!', 'GOODBYE', 'SOCIAL', 'UNKNOWN'],
  ['إلى اللقاء', 'GOODBYE', 'SOCIAL', 'UNKNOWN'],
  ['ليلة طيبة', 'GOODBYE', 'SOCIAL', 'UNKNOWN', false, false, 'EXAMPLE'],
  ['الكتاب فوق الطاولة', 'SHARE_INFORMATION', 'OTHER', 'UNKNOWN', false, false, 'EXAMPLE'],
  ['علمني الحساب', 'REQUEST_ACTIVITY', 'LEARNING', 'SELF'],
  ['علّمني الطرح', 'REQUEST_ACTIVITY', 'LEARNING', 'SELF', false, false, 'EXAMPLE'],
  ['يلا نلعبوا مع بعضنا', 'REQUEST_ACTIVITY', 'PLAY', 'SELF', false, false, 'EXAMPLE'],
  ['نلعبوا مع بعضنا', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['كيفاش تخدم الساعة؟', 'ASK_QUESTION', 'UNKNOWN', 'UNKNOWN'],
  ['كيفاش قال براكة؟', 'ASK_QUESTION', 'UNKNOWN', 'UNKNOWN'],
  ['مانحبش نلعب معاك', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['أكيد', 'ANSWER', 'UNKNOWN', 'UNKNOWN', true],
  ['أجل', 'ANSWER', 'UNKNOWN', 'UNKNOWN', true, false, 'EXAMPLE'],
  ['يمكن', 'ANSWER', 'UNKNOWN', 'UNKNOWN', true],
  ['ربما', 'ANSWER', 'UNKNOWN', 'UNKNOWN', true],
  ['مانعرفش', 'ANSWER', 'UNKNOWN', 'SELF', true],
  ['لا أدري', 'ANSWER', 'UNKNOWN', 'SELF', true],
  ['أدري', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['شيء جديد', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, true, 'NONE'],
  ['   ', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, false, 'NONE'],
  ['', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', false, false, 'NONE'],
];

for (const [input, intent, topic, targetSubject, needsContext = false, needsClarification = false, source = 'RULE'] of cases) {
  test(`classify ${JSON.stringify(input)}`, () => {
    const {
      intent: actualIntent, topic: actualTopic, targetSubject: actualTarget,
      needsContext: actualContext, needsClarification: actualClarification, source: actualSource,
      evidence, ...analysis
    } = classifyIntent(input);
    assert.deepEqual(analysis, analyzeText(input));
    assert.deepEqual(
      [actualIntent, actualTopic, actualTarget, actualContext, actualClarification, actualSource],
      [intent, topic, targetSubject, needsContext, needsClarification, source],
    );
    assert.ok(evidence.every((item) => typeof item === 'string'));
    if (source !== 'NONE') assert.ok(evidence.length);
    if (intent === 'REQUEST_ACTIVITY') {
      assert.equal(analysis.ambiguity, false);
      assert.equal(analysis.negationDetected, false);
      assert.equal(analysis.temporalQualifier, null);
    }
  });
}

const schema = ['id', 'text', 'intent', 'topic', 'subject', 'assertion', 'needsContext', 'needsClarification', 'groupId', 'split', 'source'];
const subjects = ['SELF', 'OTHER', 'UNKNOWN'];
const assertions = ['AFFIRMATION', 'NEGATION', 'REFUSAL', 'UNCERTAINTY', 'UNKNOWN_ANSWER', 'POSTPONEMENT', 'MIXED', 'UNKNOWN'];
const splits = ['train', 'dev', 'test'].map((name) => ({ name, rows: readSplit(name) }));

test('dataset schema, labels, unique IDs and minimum size', () => {
  const ids = new Set();
  for (const { name, rows } of splits) {
    assert.ok(rows.length);
    for (const row of rows) {
      assert.deepEqual(Object.keys(row).sort(), [...schema].sort());
      assert.match(row.id, /^[a-z0-9-]+$/u);
      assert.match(row.groupId, /^[a-z0-9-]+$/u);
      assert.ok(row.id.startsWith(`${row.groupId}-`));
      assert.ok(!ids.has(row.id), row.id);
      ids.add(row.id);
      assert.equal(typeof row.text, 'string');
      assert.ok(/\p{Script=Arabic}/u.test(row.text), row.id);
      assert.ok(INTENTS.includes(row.intent), row.id);
      assert.ok(TOPICS.includes(row.topic), row.id);
      assert.ok(subjects.includes(row.subject), row.id);
      assert.ok(assertions.includes(row.assertion), row.id);
      assert.equal(typeof row.needsContext, 'boolean', row.id);
      assert.equal(typeof row.needsClarification, 'boolean', row.id);
      assert.equal(row.split, name, row.id);
      assert.equal(row.source, 'SYNTHETIC', row.id);
    }
  }
  assert.ok(ids.size >= 150);
});

test('paraphrase groups and normalized utterances do not cross splits', () => {
  const textSplits = new Map();
  const groupSplits = new Map();
  for (const { name, rows } of splits) {
    for (const row of rows) {
      const { normalizedText } = normalizeTunisian(row.text);
      assert.ok(normalizedText, row.id);
      assert.equal(textSplits.get(normalizedText) ?? name, name, row.id);
      assert.equal(groupSplits.get(row.groupId) ?? name, name, row.id);
      textSplits.set(normalizedText, name);
      groupSplits.set(row.groupId, name);
    }
  }
});

test('runtime examples reproduce the train snapshot only', () => {
  const train = splits[0].rows.map(toTrainingExample);
  assert.deepEqual(trainingExamples, train);
  for (const row of train) {
    const { normalizedText } = normalizeTunisian(row.text);
    const { id, text, ...labels } = findTrainingExample(normalizedText);
    const { id: expectedId, text: expectedText, ...expectedLabels } = row;
    assert.deepEqual(labels, expectedLabels, expectedId);
  }
});

for (const { name, rows } of splits.slice(1)) {
  test(`${name} rows cannot produce a runtime example match`, () => {
    for (const row of rows) {
      const classification = classifyIntent(row.text);
      assert.equal(findTrainingExample(classification.normalizedText), undefined, row.id);
      assert.notEqual(classification.source, 'EXAMPLE', row.id);
    }
  });

  test(`${name} third-party, deferred and ambiguous utterances cannot start activities`, () => {
    for (const row of rows) {
      const classification = classifyIntent(row.text);
      if (row.intent !== 'REQUEST_ACTIVITY') assert.notEqual(classification.intent, 'REQUEST_ACTIVITY', row.id);
      if (row.subject === 'OTHER') assert.notEqual(classification.intent, 'REFUSE', row.id);
    }
  });
}
