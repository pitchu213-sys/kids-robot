import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeAssertion, analyzeText, normalizeTunisian } from './index.js';

const normalizationCases = [
  ['  إِي،  تَوَّا! ', 'اي , توة !'],
  ['أَكِيد', 'اكيد'],
  ['إييه', 'اي'],
  ['آمال', 'امال'],
  ['ٱلْكِتَاب', 'الكتاب'],
  ['مـوش', 'مش'],
  ['توه', 'توة'],
  ['عَلَـمٌ', 'علم'],
  ['مانحبش نلعب', 'ما نحبش نلعب'],
  ['ما نحب ش نلعب', 'ما نحبش نلعب'],
  ['مامشيتش', 'ما مشيتش'],
  ['مانيـش', 'ما نيش'],
  ['ماهوش', 'ما هوش'],
  ['مانعرفش؛يمكن؟', 'ما نعرفش ; يمكن ?'],
  ['ما مازالت لا لن لم مش', 'ما مازالت لا لن لم مش'],
  ['ماشي ماعندكش ماورديش', 'ماشي ماعندكش ماورديش'],
  ['كتاب جديد XYZ café', 'كتاب جديد XYZ café'],
  ['السؤال؟  الجواب!', 'السؤال ? الجواب !'],
  ['نعم\nربما', 'نعم ; ربما'],
  ['  \t ', ''],
  ['۱٬۰۰۰', '۱٬۰۰۰'],
  ['یكتب کاتب', 'يكتب كاتب'],
];

for (const [input, normalizedText] of normalizationCases) {
  test(`normalize ${JSON.stringify(input)}`, () => {
    assert.deepEqual(normalizeTunisian(input), { originalText: input, normalizedText });
    assert.equal(normalizeTunisian(normalizedText).normalizedText, normalizedText);
  });
}

const assertionCases = [
  ['إي', 'AFFIRMATION'],
  ['إييه!', 'AFFIRMATION'],
  ['بالطبيعة', 'AFFIRMATION'],
  ['أكيد.', 'AFFIRMATION'],
  ['نعم', 'AFFIRMATION'],
  ['بالتأكيد', 'AFFIRMATION'],
  ['صحيح', 'AFFIRMATION'],
  ['نحب نلعب', 'AFFIRMATION', 'SELF'],
  ['أريد القراءة', 'AFFIRMATION', 'SELF'],
  ['ما نحبش نلعب', 'REFUSAL', 'SELF', true],
  ['مانحبش نلعب', 'REFUSAL', 'SELF', true],
  ['مانحبش', 'REFUSAL', 'SELF', true],
  ['أنا ما نحب ش نحكي', 'REFUSAL', 'SELF', true],
  ['لا أريد اللعب', 'REFUSAL', 'SELF', true],
  ['أرفض', 'REFUSAL', 'SELF'],
  ['صاحبي ما يحبش يلعب', 'REFUSAL', 'OTHER', true],
  ['صاحبي مايحبش يلعب', 'REFUSAL', 'OTHER', true],
  ['صاحبتي ما تحبش تلعب', 'REFUSAL', 'OTHER', true],
  ['هو لا يريد اللعب', 'REFUSAL', 'OTHER', true],
  ['هي ترفض القراءة', 'REFUSAL', 'OTHER'],
  ['ما تحبش تلعب', 'UNKNOWN', 'UNKNOWN', true, null, true],
  ['هو مانحبش نلعب', 'UNKNOWN', 'UNKNOWN', true, null, true],
  ['ما مشيتش', 'NEGATION', 'UNKNOWN', true],
  ['أنا ما مشيتش اليوم', 'NEGATION', 'SELF', true],
  ['هو مامشاش', 'NEGATION', 'OTHER', true],
  ['لم أذهب', 'NEGATION', 'SELF', true],
  ['لن يذهب غدًا', 'NEGATION', 'OTHER', true],
  ['موش', 'NEGATION', 'UNKNOWN', true],
  ['مش', 'NEGATION', 'UNKNOWN', true],
  ['مانيش', 'NEGATION', 'SELF', true],
  ['أنا موش حزين', 'NEGATION', 'SELF', true],
  ['مانيـش فرحانة', 'NEGATION', 'SELF', true],
  ['هو ماهوش سعيد', 'NEGATION', 'OTHER', true],
  ['هي ليست حزينة', 'NEGATION', 'OTHER', true],
  ['لا!', 'NEGATION', 'UNKNOWN', true],
  ['كلا', 'NEGATION', 'UNKNOWN', true],
  ['ما نعرفش', 'UNKNOWN_ANSWER', 'SELF', true],
  ['مانعرفش', 'UNKNOWN_ANSWER', 'SELF', true],
  ['ماعنديش فكرة', 'UNKNOWN_ANSWER', 'SELF', true],
  ['لا أدري', 'UNKNOWN_ANSWER', 'SELF', true],
  ['لا أعرف', 'UNKNOWN_ANSWER', 'SELF', true],
  ['هو ما يعرفش', 'UNKNOWN_ANSWER', 'OTHER', true],
  ['ربما', 'UNCERTAINTY'],
  ['يمكن', 'UNCERTAINTY'],
  ['ممكن', 'UNCERTAINTY'],
  ['أنا مش متأكد', 'UNCERTAINTY', 'SELF', true],
  ['لست متأكدة', 'UNCERTAINTY', 'SELF', true],
  ['مش توة', 'POSTPONEMENT', 'UNKNOWN', true, 'NOT_NOW'],
  ['موش توا', 'POSTPONEMENT', 'UNKNOWN', true, 'NOT_NOW'],
  ['ليس الآن', 'POSTPONEMENT', 'UNKNOWN', true, 'NOT_NOW'],
  ['خليها لوقت آخر', 'POSTPONEMENT', 'UNKNOWN', false, 'NOT_NOW'],
  ['نحب نلعب أما موش توة', 'MIXED', 'UNKNOWN', true, 'NOT_NOW', true],
  ['إي، لا', 'MIXED', 'UNKNOWN', true, null, true],
  ['نعم؛ ربما', 'MIXED', 'UNKNOWN', false, null, true],
  ['إي، بالطبيعة!', 'AFFIRMATION'],
  ['مانحبش نلعب؛ صاحبي ما يحبش يلعب', 'MIXED', 'UNKNOWN', true, null, true],
  ['ما قلتش إني حزين', 'UNKNOWN', 'UNKNOWN', true, null, true],
  ['قال: «مانحبش نلعب»', 'UNKNOWN', 'UNKNOWN', true, null, true],
  ['هو قال، نعم', 'UNKNOWN', 'UNKNOWN', false, null, true],
  ['مانحبش نلعب؟', 'UNKNOWN', 'UNKNOWN', true, null, true],
  ['إي؟', 'UNKNOWN', 'UNKNOWN', false, null, true],
  ['نحب نلعب، شيء غير واضح', 'UNKNOWN', 'UNKNOWN', false, null, true],
  ['ما نحبش نلعب إذا هو غايب', 'UNKNOWN', 'UNKNOWN', true],
  ['مش xyz', 'UNKNOWN', 'UNKNOWN', true],
  ['مشيت', 'UNKNOWN'],
  ['ماشي', 'UNKNOWN'],
  ['صباح الخير', 'UNKNOWN'],
  ['', 'UNKNOWN'],
  ['  \t ', 'UNKNOWN'],
  ['،...!', 'UNKNOWN'],
];

for (const [input, assertion, subject = 'UNKNOWN', negationDetected = false, temporalQualifier = null, ambiguity = false] of assertionCases) {
  test(`analyze ${JSON.stringify(input)}`, () => {
    const { originalText, normalizedText, matchedRules, ...analysis } = analyzeText(input);
    assert.equal(originalText, input);
    assert.equal(normalizedText, normalizeTunisian(input).normalizedText);
    assert.deepEqual(analysis, { assertion, negationDetected, subject, temporalQualifier, ambiguity });
    assert.deepEqual(analyzeAssertion(input), { ...analysis, matchedRules });
    assert.ok(matchedRules.every((rule) => typeof rule === 'string'));
    if (assertion !== 'UNKNOWN' || ambiguity) assert.ok(matchedRules.length > 0);
  });
}
