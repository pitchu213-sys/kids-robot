import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeText, normalizeTunisian } from '../language/index.js';
import { classifyIntent } from '../intent/index.js';
import {
  createSession, processTurn, registerPrompt, resetSession, selectLanguagePack, setActiveActivity,
  tunisianAdapter as contextAdapter,
} from '../context/index.js';
import { validateAdapter as legacyValidateAdapter } from '../context/language_adapter.js';
import { createLanguagePackRegistry, DEFAULT_LOCALE, PACK_SCHEMA_VERSION, tunisianAdapter, tunisianPack, validateManifest } from './index.js';

const answers = new Map([
  ['zal', 'AFFIRMATIVE'], ['nek', 'NEGATIVE'], ['vem', 'UNCERTAIN'], ['bod', 'UNKNOWN'], ['lom vek', 'POSTPONE'],
]);
const syntheticAdapter = Object.freeze({
  normalizeText(text) {
    return typeof text === 'string' ? text.trim().toLowerCase().replace(/[_\s]+/gu, ' ') : '';
  },
  analyze(text) {
    const normalizedText = this.normalizeText(text);
    const answerKind = answers.get(normalizedText) ?? null;
    const isStop = normalizedText === 'krik nok';
    const intent = isStop ? 'STOP' : answerKind === 'POSTPONE' ? 'POSTPONE' : answerKind ? 'ANSWER' : 'UNKNOWN';
    const assertion = {
      AFFIRMATIVE: 'AFFIRMATION', NEGATIVE: 'NEGATION', UNCERTAIN: 'UNCERTAINTY', UNKNOWN: 'UNKNOWN_ANSWER', POSTPONE: 'POSTPONEMENT',
    }[answerKind] ?? 'UNKNOWN';
    const temporalQualifier = answerKind === 'POSTPONE' ? 'NOT_NOW' : null;
    const signals = {
      intent, topic: 'UNKNOWN', subject: 'UNKNOWN', targetSubject: 'UNKNOWN', normalizedText, assertion, temporalQualifier,
      needsContext: Boolean(answerKind), needsClarification: false, negationDetected: answerKind === 'NEGATIVE',
      ambiguity: false, answerKind, isStop,
    };
    return {
      languageAnalysis: { originalText: text, normalizedText, assertion, temporalQualifier },
      intentClassification: { intent },
      signals,
    };
  },
  matchesOption(input, alias) {
    return input === this.normalizeText(alias);
  },
});
const syntheticManifest = Object.freeze({
  id: 'ruby.synthetic-test', locale: 'en-x-rubytest', version: '0.1.0', schemaVersion: PACK_SCHEMA_VERSION,
  displayName: 'Synthetic test fixture', capabilities: tunisianPack.manifest.capabilities, implementationStatus: 'TEST_ONLY',
});
const syntheticPack = Object.freeze({ manifest: syntheticManifest, adapter: syntheticAdapter });
const freshRegistry = () => {
  const registry = createLanguagePackRegistry();
  registry.register(syntheticPack);
  return registry;
};
const session = (options = {}) => createSession({ sessionId: 'local', participantId: 'participant-a', now: 0, ...options });
const turn = (handle, text, now, options = {}) => processTurn(handle, text, { now, ...options });
function prompt(handle, now, overrides = {}) {
  return registerPrompt(handle, {
    questionId: 'q', presented: true, type: 'YES_NO', topic: 'PLAY', purpose: 'ACTIVITY_PROPOSAL', ...overrides,
  }, { now }).pendingQuestion;
}

const invalid = [
  [null, /manifest/u], [{ schemaVersion: 2 }, /schema version/u], [{ schemaVersion: 0 }, /schema version/u],
  [{ schemaVersion: '1' }, /schema version/u], [{ id: '' }, /pack ID/u], [{ id: 'Ruby@TN' }, /pack ID/u],
  [{ locale: '' }, /locale/u], [{ locale: 'ar_TN' }, /locale/u], [{ version: '1.2' }, /MAJOR/u],
  [{ version: '01.2.3' }, /MAJOR/u], [{ displayName: ' ' }, /displayName/u],
  [{ implementationStatus: 'DRAFT' }, /implementationStatus/u], [{ capabilities: null }, /capabilities/u],
  [{ capabilities: { textUnderstanding: 'IMPLEMENTED' } }, /capabilities/u],
  [{ capabilities: { ...syntheticManifest.capabilities, voice: 'UNKNOWN' } }, /capabilities/u],
  [{ capabilities: { ...syntheticManifest.capabilities, voice: 'IMPLEMENTED' } }, /only exposes text/u],
  [{ capabilities: { ...syntheticManifest.capabilities, asr: 'IMPLEMENTED' } }, /only exposes text/u],
  [{ capabilities: { ...syntheticManifest.capabilities, localAI: 'IMPLEMENTED' } }, /only exposes text/u],
  [{ capabilities: { ...syntheticManifest.capabilities, textUnderstanding: 'PLANNED' } }, /requires implemented text/u],
];
for (const [override, error] of invalid) {
  test(`pack manifest rejects ${JSON.stringify(override)}`, () => {
    assert.throws(() => validateManifest(override === null ? null : { ...syntheticManifest, ...override }), error);
  });
}

for (const method of ['normalizeText', 'analyze', 'matchesOption']) {
  test(`registration requires a callable ${method}`, () => {
    const registry = createLanguagePackRegistry();
    assert.throws(() => registry.register({ ...syntheticPack, adapter: { ...syntheticAdapter, [method]: true } }), new RegExp(method, 'u'));
    assert.equal(registry.list().length, 1);
  });
}

test('the registry starts with only the production Tunisian text pack', () => {
  const registry = createLanguagePackRegistry();
  assert.equal(DEFAULT_LOCALE, 'ar-TN');
  assert.deepEqual(registry.list(), [tunisianPack.manifest]);
  assert.equal(registry.select().adapter, contextAdapter);
  assert.equal(tunisianPack.manifest.capabilities.textUnderstanding, 'IMPLEMENTED');
  assert.equal(tunisianPack.manifest.implementationStatus, 'PRODUCTION');
});

test('canonical locale selection checks the exact adapter identity', () => {
  const registry = freshRegistry();
  assert.equal(registry.select('AR-tn', tunisianAdapter).adapter, tunisianAdapter);
  assert.equal(registry.select('EN-x-RUBYTEST', syntheticAdapter).manifest.locale, syntheticManifest.locale);
});

test('selected manifests are defensive immutable copies of registration input', () => {
  const registry = createLanguagePackRegistry();
  const input = { ...syntheticManifest, capabilities: { ...syntheticManifest.capabilities } };
  const registered = registry.register({ manifest: input, adapter: syntheticAdapter });
  input.displayName = 'changed';
  input.capabilities.voice = 'IMPLEMENTED';
  assert.equal(registered.manifest.displayName, syntheticManifest.displayName);
  assert.equal(registered.manifest.capabilities.voice, 'PLANNED');
  assert.ok(Object.isFrozen(registered.manifest.capabilities));
  assert.ok(Object.isFrozen(registry.list()));
});

test('an identical second registration is rejected', () => {
  const registry = freshRegistry();
  assert.throws(() => registry.register(syntheticPack), /Duplicate language pack ID/u);
});

test('an existing ID cannot be assigned to another locale or version', () => {
  const registry = freshRegistry();
  assert.throws(
    () => registry.register({ manifest: { ...syntheticManifest, locale: 'en-CA', version: '2.0.0' }, adapter: { ...syntheticAdapter } }),
    /Duplicate language pack ID/u,
  );
});

test('a differently cased locale cannot be registered under another ID', () => {
  const registry = freshRegistry();
  assert.throws(
    () => registry.register({ manifest: { ...syntheticManifest, id: 'ruby.conflict', locale: 'EN-x-RUBYTEST' }, adapter: { ...syntheticAdapter } }),
    /Duplicate language pack locale/u,
  );
  assert.equal(registry.list().length, 2);
});

test('one adapter instance cannot represent conflicting registered pack identities', () => {
  const registry = freshRegistry();
  assert.throws(
    () => registry.register({ ...syntheticPack, manifest: { ...syntheticManifest, id: 'ruby.other', locale: 'en-CA' } }),
    /Adapter already belongs/u,
  );
});

for (const locale of ['fr-FR', 'ar', 'ar-EG', 'ar-TN-x-unknown']) {
  test(`registry and registry-bound session reject unsupported locale ${locale}`, () => {
    const registry = freshRegistry();
    const handle = session({ registry });
    assert.throws(() => registry.select(locale), /Unsupported/u);
    assert.throws(() => session({ registry, locale }), /Unsupported/u);
    assert.throws(() => selectLanguagePack(handle, locale, { now: 1 }), /Unsupported/u);
    assert.throws(() => turn(handle, 'إي', 1, { locale }), /Unsupported/u);
    assert.equal(handle.state.locale, 'ar-TN');
    assert.equal(handle.state.updatedAt, 0);
  });
}

test('default construction and unconfigured production-language changes reject unsupported locales', () => {
  assert.throws(() => session({ locale: 'en-CA' }), /Unsupported/u);
  assert.throws(() => turn(session(), 'ZAL', 1, { locale: 'en-CA' }), /Unsupported/u);
});

test('unsupported or mismatched adapters fail before session state advances', () => {
  const registry = freshRegistry();
  const handle = session({ registry });
  assert.throws(() => registry.select('ar-TN', syntheticAdapter), /does not belong/u);
  assert.throws(() => session({ registry, locale: syntheticManifest.locale, adapter: tunisianAdapter }), /does not belong/u);
  assert.throws(() => turn(handle, 'إي', 1, { adapter: syntheticAdapter }), /does not belong/u);
  assert.throws(() => turn(handle, 'ZAL', 1, { locale: syntheticManifest.locale, adapter: tunisianAdapter }), /does not belong/u);
  assert.equal(handle.state.updatedAt, 0);
});

test('registry-bound analysis rejects a pack that returns an incomplete signal envelope', () => {
  const registry = createLanguagePackRegistry();
  const adapter = { ...syntheticAdapter, analyze() { return { signals: { intent: 'STOP' } }; } };
  registry.register({ ...syntheticPack, adapter });
  const handle = session({ registry, locale: syntheticManifest.locale });
  assert.throws(() => turn(handle, 'KRik Nok', 1), /invalid analysis/u);
  assert.equal(handle.state.updatedAt, 0);
});

test('legacy direct adapter injection retains a host-defined locale label', () => {
  const handle = session({ adapter: syntheticAdapter, locale: 'x-legacy' });
  assert.equal(legacyValidateAdapter(syntheticAdapter), syntheticAdapter);
  prompt(handle, 1);
  assert.equal(turn(handle, 'ZAL', 2).resolvedIntent, 'ACCEPT_ACTIVITY');
});

for (const text of ['إي', 'مانحبش نلعب', 'نحب نلعب أما موش توة', 'أنا موش حزين', 'علاش السماء زرقاء', 'براكة يا روبي']) {
  test(`registered Tunisian pack preserves original analysis for ${text}`, () => {
    const { adapter } = freshRegistry().select('ar-TN');
    const output = adapter.analyze(text);
    assert.equal(adapter.normalizeText(text), normalizeTunisian(text).normalizedText);
    assert.deepEqual(output.languageAnalysis, analyzeText(text));
    assert.deepEqual(output.intentClassification, classifyIntent(text));
    for (const key of ['assertion', 'subject', 'negationDetected', 'ambiguity', 'temporalQualifier']) {
      assert.equal(output.signals[key], output.languageAnalysis[key]);
    }
    const handle = session({ registry: freshRegistry() });
    const registeredTurn = turn(handle, text, 1);
    assert.deepEqual(registeredTurn.languageAnalysis, output.languageAnalysis);
    assert.deepEqual(registeredTurn.intentClassification, output.intentClassification);
  });
}

for (const [text, intent, status] of [
  [' ZAL ', 'ACCEPT_ACTIVITY', 'RESOLVED'], ['NEK', 'REFUSE', 'RESOLVED'], ['LOM_VEK', 'POSTPONE', 'RESOLVED'],
  ['BOD', 'ANSWER', 'UNRESOLVED'], ['VEM', 'ANSWER', 'UNRESOLVED'], ['KRik__NOK', 'STOP', 'RESOLVED'],
  ['إي', 'UNKNOWN', 'UNRESOLVED'], ['not krik nok', 'UNKNOWN', 'UNRESOLVED'],
]) {
  test(`registered synthetic pack handles ${text} through universal context`, () => {
    const handle = session({ registry: freshRegistry(), locale: syntheticManifest.locale });
    const { questionRef } = prompt(handle, 1);
    const result = turn(handle, text, 2, { questionRef });
    assert.equal(result.resolvedIntent, intent);
    assert.equal(result.resolutionStatus, status);
    assert.equal(result.session.locale, syntheticManifest.locale);
    assert.equal(result.session.activeActivity, null);
  });
}

test('the registered synthetic pack resolves its own normalized option aliases', () => {
  const handle = session({ registry: freshRegistry(), locale: syntheticManifest.locale });
  const { questionRef } = prompt(handle, 1, {
    type: 'CHOICE', topic: 'LEARNING', purpose: 'EDUCATION',
    options: [{ optionId: 'STAR', aliases: ['Omi__Tar'] }, { optionId: 'SUN', aliases: ['Ke Vo'] }],
  });
  assert.equal(turn(handle, 'OMI TAR', 2, { questionRef }).selectedOptionId, 'STAR');
});

test('explicitly changing the registered pack clears temporary context before the next turn', () => {
  const handle = session({ registry: freshRegistry() });
  turn(handle, 'صباح الخير', 1);
  setActiveActivity(handle, { activityId: 'game', topic: 'PLAY' }, { now: 2 });
  prompt(handle, 3, { text: 'هل تريد أن نلعب؟' });
  const switched = selectLanguagePack(handle, syntheticManifest.locale, { now: 4 });
  assert.equal(switched.locale, syntheticManifest.locale);
  assert.equal(switched.activeActivity, null);
  assert.equal(switched.pendingQuestion, null);
  assert.deepEqual(switched.recentTurns, []);
  assert.equal(switched.currentTopic, 'UNKNOWN');
  assert.equal(switched.lastIntent, null);
});

test('pack selection on a turn selects its registered adapter and clears prior state', () => {
  const handle = session({ registry: freshRegistry() });
  prompt(handle, 1);
  const result = turn(handle, 'ZAL', 2, { locale: 'EN-x-RUBYTEST', adapter: syntheticAdapter });
  assert.equal(result.session.locale, syntheticManifest.locale);
  assert.ok(result.evidence.includes('language-changed'));
  assert.equal(result.resolutionStatus, 'UNRESOLVED');
  assert.equal(result.session.pendingQuestion, null);
  assert.deepEqual(result.session.recentTurns.map(({ text }) => text), ['ZAL']);
});

test('selecting the same pack preserves a still-valid pending question', () => {
  const handle = session({ registry: freshRegistry() });
  const { questionRef } = prompt(handle, 1);
  assert.equal(selectLanguagePack(handle, 'AR-tn', { now: 2 }).pendingQuestion.questionRef, questionRef);
  assert.equal(turn(handle, 'إي', 3, { questionRef }).resolvedIntent, 'ACCEPT_ACTIVITY');
});

test('two simultaneous sessions can use different registered packs', async () => {
  const registry = freshRegistry();
  const arabic = session({ registry, sessionId: 'ar-local' });
  const synthetic = session({ registry, sessionId: 'synthetic-local', locale: syntheticManifest.locale });
  const questionA = prompt(arabic, 1);
  const questionB = prompt(synthetic, 1, { topic: 'STORY' });
  const [a, b] = await Promise.all([
    Promise.resolve().then(() => turn(arabic, 'إي', 2, { questionRef: questionA.questionRef })),
    Promise.resolve().then(() => turn(synthetic, 'NEK', 2, { questionRef: questionB.questionRef })),
  ]);
  assert.equal(a.resolvedTopic, 'PLAY');
  assert.equal(a.resolvedIntent, 'ACCEPT_ACTIVITY');
  assert.equal(b.resolvedTopic, 'STORY');
  assert.equal(b.resolvedIntent, 'REFUSE');
});

const resetCases = [
  ['participant change', (handle) => turn(handle, '', 2, { participantId: 'participant-b' }), 3, 'إي'],
  ['pack change', (handle) => selectLanguagePack(handle, syntheticManifest.locale, { now: 2 }), 3, 'ZAL'],
  ['session expiration', () => {}, 300_001, 'إي'],
  ['explicit context reset', (handle) => resetSession(handle, { now: 2 }), 3, 'إي'],
];
for (const [name, reset, now, answer] of resetCases) {
  test(`stale reference after ${name} cannot accept a reused question ID`, () => {
    const handle = session({ registry: freshRegistry() });
    const before = prompt(handle, 1);
    reset(handle);
    const after = prompt(handle, now, { topic: 'STORY' });
    assert.equal(before.questionId, after.questionId);
    assert.ok(after.questionRef.epoch > before.questionRef.epoch);
    const stale = turn(handle, answer, now + 1, { questionRef: before.questionRef });
    assert.equal(stale.resolutionStatus, 'UNRESOLVED');
    assert.ok(stale.ambiguityFlags.includes('STALE_QUESTION_REF'));
    assert.equal(stale.session.pendingQuestion.questionRef, after.questionRef);
    assert.equal(stale.session.activeActivity, null);
    assert.deepEqual(stale.session.recentTurns, []);
    const bare = turn(handle, answer, now + 2, { questionId: before.questionId });
    assert.equal(bare.resolvedIntent, 'UNKNOWN');
    assert.ok(bare.ambiguityFlags.includes('STALE_QUESTION_ID'));
    const current = turn(handle, answer, now + 3, { questionRef: after.questionRef });
    assert.equal(current.resolvedIntent, 'ACCEPT_ACTIVITY');
    assert.equal(current.resolvedTopic, 'STORY');
    assert.equal(current.relatedQuestionRef, after.questionRef);
  });
}

test('the exact inactivity boundary invalidates a presented reference', () => {
  const handle = session();
  const { questionRef } = prompt(handle, 1);
  const result = turn(handle, 'إي', 300_001, { questionRef });
  assert.equal(result.resolvedIntent, 'UNKNOWN');
  assert.ok(result.evidence.includes('session-expired'));
  assert.ok(result.ambiguityFlags.includes('STALE_QUESTION_REF'));
});

test('a reference is rejected at the pending question expiry boundary', () => {
  const handle = session();
  const { questionRef } = prompt(handle, 1, { expiresAt: 6 });
  assert.equal(turn(handle, 'إي', 6, { questionRef }).session.pendingQuestion, null);
});

test('a consumed reference cannot be used to answer again', () => {
  const handle = session();
  const { questionRef } = prompt(handle, 1);
  assert.equal(turn(handle, 'إي', 2, { questionRef }).resolvedIntent, 'ACCEPT_ACTIVITY');
  assert.equal(turn(handle, 'إي', 3, { questionRef }).resolvedIntent, 'UNKNOWN');
});

test('a stale reference cannot pass through an explicit activity request', () => {
  const handle = session();
  const previous = prompt(handle, 1);
  const current = prompt(handle, 2, { questionId: 'new', topic: 'STORY' });
  const result = turn(handle, 'نحب نلعب', 3, { questionRef: previous.questionRef });
  assert.equal(result.intentClassification.intent, 'REQUEST_ACTIVITY');
  assert.equal(result.resolvedIntent, 'UNKNOWN');
  assert.equal(result.session.pendingQuestion.questionRef, current.questionRef);
});

test('an opaque question reference from another handle fails even with equal fields', () => {
  const first = session();
  const second = session();
  const a = prompt(first, 1);
  const b = prompt(second, 1);
  assert.deepEqual(a.questionRef, b.questionRef);
  assert.notEqual(a.questionRef, b.questionRef);
  assert.equal(turn(second, 'إي', 2, { questionRef: a.questionRef }).resolvedIntent, 'UNKNOWN');
  assert.equal(turn(second, 'إي', 3, { questionRef: b.questionRef }).resolvedIntent, 'ACCEPT_ACTIVITY');
});

test('a direct stop remains immediate with a stale reference', () => {
  const handle = session();
  const { questionRef } = prompt(handle, 1);
  prompt(handle, 2, { questionId: 'next' });
  const result = turn(handle, 'براكة يا روبي', 3, { questionRef });
  assert.equal(result.resolvedIntent, 'STOP');
  assert.equal(result.session.pendingQuestion, null);
});

test('an initial-epoch bare ID remains compatible', () => {
  const handle = session();
  const { questionId } = prompt(handle, 1);
  assert.equal(turn(handle, 'إي', 2, { questionId }).resolvedIntent, 'ACCEPT_ACTIVITY');
});

test('live untagged replies can answer the current prompt after reset', () => {
  const handle = session();
  prompt(handle, 1);
  resetSession(handle, { now: 2 });
  prompt(handle, 3);
  assert.equal(turn(handle, 'إي', 4).resolvedIntent, 'ACCEPT_ACTIVITY');
});
