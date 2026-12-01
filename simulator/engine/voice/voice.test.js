import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ACTION_TYPES, decideInteraction } from '../decision/index.js';
import { decision as semanticDecision } from '../decision/action_types.js';
import { createSession, processTurn } from '../context/index.js';
import { createLanguagePackRegistry, tunisianPack } from '../language-packs/index.js';
import {
  composeVoice, createVoiceRegistry, DEFAULT_VOICE_PACK_ID, msaVoicePack, RESPONSE_CATALOG, RESPONSE_KEYS,
  validateVoicePack,
} from './index.js';

const activityActions = new Set(['PROPOSE_ACTIVITY', 'REQUEST_ACTIVITY_START', 'REQUEST_ACTIVITY_SWITCH']);
const safetyActions = new Set(['SAFE_RESPONSE', 'ENCOURAGE_TRUSTED_ADULT']);
const useStatus = (action) => action === 'STOP_ACTIVITY' ? 'NOT_REQUIRED' : action === 'ENCOURAGE_TRUSTED_ADULT' ? 'BLOCK' : 'ALLOW';
function decision(action, overrides = {}) {
  const fields = activityActions.has(action) ? { topic: 'PLAY', activityId: 'memory-game' } : {};
  return { ...semanticDecision(action, useStatus(action), 'FIXTURE_DECISION', fields), ...overrides };
}

const proposalQuestion = {
  type: 'YES_NO', topic: 'PLAY', purpose: 'ACTIVITY_PROPOSAL', activityId: 'memory-game', options: [],
};
const choiceQuestion = {
  type: 'CHOICE', topic: 'LEARNING', purpose: 'CLARIFICATION', activityId: null,
  options: [{ optionId: 'SPACE', aliases: ['space'] }, { optionId: 'ANIMALS', aliases: ['animals'] }],
};
function asset(clipId, action, overrides = {}) {
  const question = action === 'PROPOSE_ACTIVITY' ? proposalQuestion : null;
  const role = safetyActions.has(action) ? 'SAFETY' : action === 'CLARIFY' ? 'CLARIFICATION' : 'COMPLETE_RESPONSE';
  return {
    clipId, text: question ? 'Would you like to play the memory game?' : 'Fixture recording.',
    localAudioPath: `audio/fixture/${clipId}.mp3`, role, responseKeys: [RESPONSE_CATALOG[action].responseKey],
    permittedContexts: [
      { action, safetyStatus: useStatus(action), ...(question ? { activityId: question.activityId, topic: question.topic } : {}) },
    ],
    forbiddenContexts: [], presentationHint: 'CALM', approvalStatus: 'APPROVED', durationMs: 500, question, ...overrides,
  };
}

function variant(variantId, action, clipIds, overrides = {}) {
  const { responseKey, purpose } = RESPONSE_CATALOG[action];
  return { variantId, action, responseKey, purpose, clipIds, kind: 'COMPLETE', approvalStatus: 'APPROVED', ...overrides };
}

function pack(assets, variants, overrides = {}) {
  return {
    id: 'ruby.fixture', outputLocale: 'en-x-fixture', voiceIdentity: 'fixture-v1', version: '1.0.0',
    schemaVersion: 1, implementationStatus: 'TEST_ONLY', assets, variants, ...overrides,
  };
}

function environment(assets, variants, overrides) {
  const registry = createVoiceRegistry({ allowTestPacks: true });
  const registered = registry.register(pack(assets, variants, overrides));
  return {
    registry, voicePackId: registered.id, availableAudioPaths: assets.map(({ localAudioPath }) => localAudioPath),
  };
}

function complete(action, overrides, variantOverrides) {
  const clip = asset('one', action, overrides);
  return environment([clip], [variant('primary', action, ['one'], variantOverrides)]);
}

function plan(action, fixture, overrides = {}, decisionOverrides = {}) {
  return composeVoice({ decision: decision(action, decisionOverrides), ...fixture, ...overrides });
}

function noAudio(output, status = 'UNAVAILABLE') {
  assert.equal(output.status, status);
  assert.deepEqual(output.approvedClipIds, []);
  assert.deepEqual(output.playbackSequence, []);
  assert.equal(output.pendingQuestion, null);
}

for (const action of ACTION_TYPES) {
  test(`semantic coverage and Decision Engine response key parity for ${action}`, () => {
    const input = decision(action);
    assert.equal(RESPONSE_CATALOG[action].responseKey, input.responseKey);
    if (action === 'NO_ACTION') {
      noAudio(composeVoice({ decision: input }), 'SILENT');
      return;
    }
    const output = composeVoice({ decision: input, ...complete(action) });
    assert.equal(output.status, 'SPEAK');
    assert.deepEqual(output.approvedClipIds, ['one']);
    assert.equal(output.responseKey, input.responseKey);
    assert.ok(output.reasonCodes.includes('APPROVED_COMPLETE_RESPONSE'));
  });
}

test('default production pack has no clips or playback plans for unrecorded drafts', () => {
  assert.equal(msaVoicePack.id, DEFAULT_VOICE_PACK_ID);
  assert.equal(msaVoicePack.outputLocale, 'ar');
  assert.equal(msaVoicePack.implementationStatus, 'RECORDING_PLAN');
  assert.equal(msaVoicePack.assets.length, 0);
  for (const action of ACTION_TYPES) {
    noAudio(plan(action), ['NO_ACTION', 'STOP_ACTIVITY', ...safetyActions].includes(action) ? 'SILENT' : 'UNAVAILABLE');
  }
});

test('an approved complete plan contains only clip references and reviewed presentation hints', () => {
  const output = plan('GREET', complete('GREET', { presentationHint: 'FRIENDLY' }));
  assert.deepEqual(output.playbackSequence, [{ clipId: 'one', localAudioPath: 'audio/fixture/one.mp3', durationMs: 500 }]);
  assert.deepEqual(output.presentationHints, ['FRIENDLY']);
  assert.ok(!JSON.stringify(output).includes('Fixture recording'));
});

test('duration is omitted when the pack has no verified value', () => {
  const output = plan('GREET', complete('GREET', { durationMs: undefined }));
  assert.ok(!Object.hasOwn(output.playbackSequence[0], 'durationMs'));
});

const modularAssets = [
  asset('reaction', 'GREET', { role: 'REACTION' }),
  asset('reply', 'GREET', { role: 'RESPONSE' }),
  asset('follow', 'GREET', { role: 'FOLLOW_UP' }),
];
const modular = variant('modular', 'GREET', modularAssets.map(({ clipId }) => clipId), { kind: 'MODULAR' });

test('a reviewed three-clip sequence preserves the manifest order', () => {
  const output = plan('GREET', environment(modularAssets, [modular]));
  assert.equal(output.status, 'SPEAK');
  assert.deepEqual(output.approvedClipIds, ['reaction', 'reply', 'follow']);
  assert.deepEqual(output.reasonCodes, ['APPROVED_MODULAR_SEQUENCE']);
});

test('matching roles alone cannot construct a sequence', () => {
  noAudio(plan('GREET', environment(modularAssets, [])));
});

test('an approved complete recording takes priority over a modular sequence', () => {
  const full = asset('full', 'GREET');
  const fixture = environment([...modularAssets, full], [modular, variant('full-variant', 'GREET', ['full'])]);
  assert.deepEqual(plan('GREET', fixture).approvedClipIds, ['full']);
});

test('an available approved modular sequence remains eligible if complete audio is missing', () => {
  const fixture = environment([...modularAssets, asset('full', 'GREET')], [variant('full-variant', 'GREET', ['full']), modular]);
  const output = plan('GREET', fixture, { availableAudioPaths: fixture.availableAudioPaths.slice(0, 3) });
  assert.equal(output.variantId, 'modular');
});

test('configurable clip budget can reject a three-clip sequence', () => {
  noAudio(plan('GREET', environment(modularAssets, [modular]), { policy: { maxClips: 2 } }));
});

test('a sequence with one missing recording remains silent rather than playing a fragment', () => {
  const fixture = environment(modularAssets, [modular]);
  noAudio(plan('GREET', fixture, { availableAudioPaths: fixture.availableAudioPaths.slice(0, 2) }));
});

for (const approvalStatus of ['NEEDS_RECORDING', 'NEEDS_REVIEW']) {
  test(`clip marked ${approvalStatus} is ineligible even if its path is present`, () =>
    noAudio(plan('GREET', complete('GREET', { approvalStatus }))));
  test(`variant marked ${approvalStatus} is ineligible even with approved clips`, () =>
    noAudio(plan('GREET', complete('GREET', {}, { approvalStatus }))));
}

test('an approved clip must also be present in host-verified availability', () => {
  const output = plan('GREET', complete('GREET'), { availableAudioPaths: [] });
  noAudio(output);
  assert.deepEqual(output.reasonCodes, ['NO_AVAILABLE_COMPATIBLE_AUDIO']);
});

test('audio is unavailable when no local availability is supplied', () => {
  noAudio(plan('GREET', complete('GREET'), { availableAudioPaths: undefined }));
});

test('explicit forbidden context wins even when a permitted context matches', () => {
  noAudio(plan('GREET', complete('GREET', { forbiddenContexts: [{ reasonCode: 'FIXTURE_DECISION' }] })));
});

test('unknown or incompatible declared contexts cannot be ignored', () => {
  assert.throws(() => complete('GREET', { permittedContexts: [{ arbitrary: 'foo' }] }), /asset schema/u);
  noAudio(plan('GREET', complete('GREET', { permittedContexts: [{ topic: 'STORY' }] })));
});

for (const path of [
  'https://example.invalid/audio.mp3', 'file:///audio/one.mp3', '//host/audio/x.mp3', '/audio/x.mp3',
  '../audio/x.mp3', 'audio/../x.mp3', 'audio/%2e%2e/x.mp3', 'audio\\one.mp3', 'C:/audio/x.mp3',
  'audio/x.mp3?foo=x', 'audio/x.mp3#clip', 'audio/.hidden.mp3', 'audio//x.mp3', 'audio/x.exe',
  'audio/NUL.mp3', 'audio/COM1/clip.wav',
]) {
  test(`local manifest paths reject ${path}`, () => {
    assert.throws(() => complete('GREET', { localAudioPath: path }), /local path/u);
  });
}

test('availability with an unsafe path fails closed', () => {
  noAudio(plan('GREET', complete('GREET'), { availableAudioPaths: ['audio/%2e%2e/x.mp3'] }));
});

for (const [name, assets, variants, message] of [
  ['wrong order', modularAssets, [{ ...modular, clipIds: ['reply', 'reaction'] }], /clip roles/u],
  ['duplicate sequence clip', modularAssets, [{ ...modular, clipIds: ['reaction', 'reply', 'reply'] }], /variant/u],
  ['missing clip ID', [], [variant('invalid', 'GREET', ['unknown'])], /variant/u],
  ['complete clip with modular role', modularAssets, [variant('invalid', 'GREET', ['reply'])], /clip roles/u],
  ['incompatible response key', [asset('other', 'GOODBYE')], [variant('invalid', 'GREET', ['other'])], /incompatible/u],
  ['start confirmation', [asset('start', 'REQUEST_ACTIVITY_START')], [variant('invalid', 'REQUEST_ACTIVITY_START', ['start'], { purpose: 'ACTIVITY_STARTED' })], /variant/u],
  ['switch confirmation', [asset('switch', 'REQUEST_ACTIVITY_SWITCH')], [variant('invalid', 'REQUEST_ACTIVITY_SWITCH', ['switch'], { purpose: 'ACTIVITY_SWITCHED' })], /variant/u],
  ['unverified factual answer', [asset('lookup', 'KNOWLEDGE_LOOKUP')], [variant('invalid', 'KNOWLEDGE_LOOKUP', ['lookup'], { purpose: 'FACTUAL_ANSWER' })], /variant/u],
  ['answer grading', [asset('graded', 'PROCESS_CONTEXTUAL_ANSWER')], [variant('invalid', 'PROCESS_CONTEXTUAL_ANSWER', ['graded'], { purpose: 'GRADE_CORRECT' })], /variant/u],
  ['safety with a follow-up', [asset('safe', 'SAFE_RESPONSE', { role: 'RESPONSE' }), asset('more', 'SAFE_RESPONSE', { role: 'FOLLOW_UP' })],
    [variant('invalid', 'SAFE_RESPONSE', ['safe', 'more'], { kind: 'MODULAR' })], /clip roles/u],
]) {
  test(`pack rejects invalid composition ${name}`, () => assert.throws(() => environment(assets, variants), message));
}

test('activity proposal speaks only for the exact activity and topic', () => {
  const fixture = complete('PROPOSE_ACTIVITY');
  assert.deepEqual(plan('PROPOSE_ACTIVITY', fixture).pendingQuestion, proposalQuestion);
  noAudio(plan('PROPOSE_ACTIVITY', fixture, {}, { activityId: 'other-game' }));
  noAudio(plan('PROPOSE_ACTIVITY', fixture, {}, { topic: 'STORY' }));
  noAudio(plan('PROPOSE_ACTIVITY', fixture, {}, { activityId: null }));
});

test('an unavailable proposal provides no question metadata', () =>
  noAudio(plan('PROPOSE_ACTIVITY', complete('PROPOSE_ACTIVITY'), { availableAudioPaths: [] })));

test('question metadata contains no presentation confirmation or preassigned question ID', () => {
  const { pendingQuestion } = plan('PROPOSE_ACTIVITY', complete('PROPOSE_ACTIVITY'));
  assert.ok(Object.isFrozen(pendingQuestion));
  for (const field of ['presented', 'questionId', 'createdAt', 'expiresAt']) assert.ok(!Object.hasOwn(pendingQuestion, field));
});

test('a clarification choice preserves both approved option IDs and aliases', () => {
  const fixture = complete('CLARIFY', { text: 'Space or animals?', question: choiceQuestion });
  assert.deepEqual(plan('CLARIFY', fixture, {}, { topic: 'LEARNING' }).pendingQuestion, choiceQuestion);
  noAudio(plan('CLARIFY', fixture));
});

test('modular proposal presents the question only as the last clip', () => {
  const reaction = asset('reaction', 'PROPOSE_ACTIVITY', { text: 'I have an idea.', question: null, role: 'REACTION' });
  const question = asset('spoken', 'PROPOSE_ACTIVITY', { role: 'RESPONSE' });
  const fixture = environment([reaction, question], [variant('ask', 'PROPOSE_ACTIVITY', ['reaction', 'spoken'], { kind: 'MODULAR' })]);
  assert.deepEqual(plan('PROPOSE_ACTIVITY', fixture).pendingQuestion, proposalQuestion);
});

test('a modular sequence cannot put the question before an unrelated follow-up', () => {
  const question = asset('spoken', 'PROPOSE_ACTIVITY', { role: 'RESPONSE' });
  const followUp = asset('follow-up', 'PROPOSE_ACTIVITY', { role: 'FOLLOW_UP', text: 'Okay.', question: null });
  const draft = variant('invalid', 'PROPOSE_ACTIVITY', ['spoken', 'follow-up'], { kind: 'MODULAR' });
  assert.throws(() => environment([question, followUp], [draft]), /Question placement/u);
});

for (const [name, action, fields, expected] of [
  ['without metadata', 'CLARIFY', { text: 'What do you mean?' }, /Transcript/u],
  ['without question punctuation', 'PROPOSE_ACTIVITY', { text: 'Would you play' }, /Transcript/u],
  ['with two questions', 'PROPOSE_ACTIVITY', { text: 'Ready? Play?' }, /Transcript/u],
  ['outside an allowed response', 'GREET', { text: 'Ready?', question: proposalQuestion }, /Question placement/u],
  ['without exact activity scope', 'PROPOSE_ACTIVITY', { permittedContexts: [{ action: 'PROPOSE_ACTIVITY' }] }, /exact permitted context/u],
  ['with duplicated choice IDs', 'CLARIFY', { text: 'Which?', question: { ...choiceQuestion, options: [choiceQuestion.options[0], choiceQuestion.options[0]] } }, /question metadata/u],
  ['after safety guidance', 'SAFE_RESPONSE', { text: 'Ready?', question: proposalQuestion }, /Question placement/u],
]) {
  test(`pack rejects question ${name}`, () => assert.throws(() => complete(action, fields), expected));
}

for (const safetyStatus of ['BLOCK', 'UNKNOWN']) {
  test(`${safetyStatus} cannot play an ordinary decision even with an approved clip`, () => {
    noAudio(plan('GREET', complete('GREET'), {}, { safetyStatus }), 'SILENT');
  });
  test(`${safetyStatus} can play a specifically authorized safety fallback`, () => {
    const fixture = complete('SAFE_RESPONSE', { permittedContexts: [{ action: 'SAFE_RESPONSE', safetyStatus }] });
    const status = plan('SAFE_RESPONSE', fixture, {}, { safetyStatus });
    assert.equal(status.status, 'SPEAK');
    assert.equal(status.pendingQuestion, null);
  });
  test(`${safetyStatus} stays silent when safety approval scope is broad or audio is missing`, () => {
    noAudio(plan('SAFE_RESPONSE', complete('SAFE_RESPONSE', { permittedContexts: [{ action: 'SAFE_RESPONSE' }] }), {}, { safetyStatus }), 'SILENT');
  });
}

test('an action and response key mismatch fails closed', () => {
  noAudio(plan('GREET', complete('GREET'), {}, { responseKey: 'safety.fallback', safetyStatus: 'BLOCK' }));
});

test('safety actions and stops ignore malformed repetition history', () => {
  for (const action of ['SAFE_RESPONSE', 'ENCOURAGE_TRUSTED_ADULT', 'STOP_ACTIVITY']) {
    assert.equal(plan(action, complete(action), { recentVariantIds: 12 }).status, 'SPEAK');
  }
});

test('missing stop acknowledgement never creates a follow-up or playback dependency', () => {
  noAudio(plan('STOP_ACTIVITY', complete('STOP_ACTIVITY'), { availableAudioPaths: [] }), 'SILENT');
  noAudio(plan('STOP_ACTIVITY', {}, { voicePackId: 'unsupported' }), 'SILENT');
});

test('no action stays silent even with malformed output selection and availability', () => {
  noAudio(plan('NO_ACTION', {}, { registry: null, availableAudioPaths: 42 }), 'SILENT');
});

function variantsFor(action) {
  const clips = [asset('first', action), asset('second', action), asset('third', action)];
  return environment(clips, clips.map(({ clipId }) => variant(clipId, action, [clipId])));
}

test('complete variants avoid repeating the immediate prior response when alternatives exist', () => {
  const fixture = variantsFor('GREET');
  assert.equal(plan('GREET', fixture, { recentVariantIds: ['first'] }).variantId, 'second');
});

test('the stable least-recent eligible variant wins', () => {
  const fixture = variantsFor('GREET');
  assert.equal(plan('GREET', fixture, { recentVariantIds: ['third', 'first', 'second'] }).variantId, 'third');
});

test('history is bounded to its configured suffix', () => {
  const fixture = variantsFor('GREET');
  const limited = plan('GREET', fixture, { recentVariantIds: ['unvalidated spaces', 'first', 'second'], policy: { recentHistoryLimit: 1 } });
  assert.equal(limited.variantId, 'first');
});

test('history can be disabled', () => {
  const fixture = variantsFor('GREET');
  assert.equal(plan('GREET', fixture, { recentVariantIds: ['first'], policy: { recentHistoryLimit: 0 } }).variantId, 'first');
});

test('the only suitable response may repeat', () => {
  assert.equal(plan('GREET', complete('GREET'), { recentVariantIds: ['primary'] }).variantId, 'primary');
});

test('repetition never selects an unavailable alternative', () => {
  const fixture = variantsFor('GREET');
  assert.equal(plan('GREET', fixture, { availableAudioPaths: fixture.availableAudioPaths.slice(0, 1), recentVariantIds: ['first'] }).variantId, 'first');
});

test('stop and safety keep their first eligible plan regardless of recent playback', () => {
  for (const action of ['STOP_ACTIVITY', 'SAFE_RESPONSE']) {
    assert.equal(plan(action, variantsFor(action), { recentVariantIds: ['first'] }).variantId, 'first');
  }
});

test('invalid policy or current history segment is ineligible for ordinary speech', () => {
  const fixture = complete('GREET');
  noAudio(plan('GREET', fixture, { policy: { maxClips: 0 } }));
  noAudio(plan('GREET', fixture, { recentVariantIds: [23] }));
});

test('production registry rejects an explicitly test-only voice pack', () => {
  assert.throws(() => createVoiceRegistry().register(pack([], [])), /test registry/u);
});

test('invalid manifest or duplicate voice pack identity cannot register', () => {
  assert.throws(() => validateVoicePack(pack([], [], { schemaVersion: 9 })), /schema version/u);
  assert.throws(() => validateVoicePack(pack([], [], { outputLocale: 'bad_locale' })), /locale/u);
  const { registry } = complete('GREET');
  assert.throws(() => registry.register(pack([], [])), /Duplicate/u);
  assert.throws(() => registry.register(pack([], [], { id: 'ruby.other' })), /Duplicate/u);
});

test('recording-plan packs cannot claim approved clips or variant bindings', () => {
  assert.throws(() => validateVoicePack(pack([asset('one', 'GREET')], [], { implementationStatus: 'RECORDING_PLAN' })), /cannot declare/u);
});

test('a requested unsupported output voice does not fall back to another voice', () => {
  noAudio(plan('GREET', complete('GREET'), { voicePackId: 'unknown' }));
});

test('different input language metadata does not change the selected output voice', () => {
  const voice = complete('GREET');
  assert.deepEqual(plan('GREET', voice, { inputLocale: 'ar-TN' }), plan('GREET', voice, { inputLocale: 'en-x-synthetic' }));
});

test('the host can explicitly select a different registered synthetic voice identity and output locale', () => {
  const fixture = complete('GREET');
  const alternate = asset('different', 'GREET');
  fixture.registry.register(pack([alternate], [variant('alternate', 'GREET', ['different'])], {
    id: 'ruby.alternate', outputLocale: 'de-x-fixture', voiceIdentity: 'alternate-v1',
  }));
  const output = plan('GREET', fixture, { voicePackId: 'ruby.alternate', availableAudioPaths: [alternate.localAudioPath] });
  assert.equal(output.voicePackId, 'ruby.alternate');
  assert.deepEqual(output.approvedClipIds, ['different']);
});

test('production decisions connect without requiring participant speech or an input language at composition', () => {
  const session = createSession({ sessionId: 'sample', participantId: 'anonymous', now: 0 });
  const contextResolution = processTurn(session, 'أهلا', { now: 1 });
  const { languageAnalysis, intentClassification } = contextResolution;
  const verified = decideInteraction({
    languageAnalysis, intentClassification, contextResolution, session: contextResolution.session,
    languagePack: tunisianPack.manifest, preTurn: null, activeActivity: null, now: 1, catalog: [], entitlements: {},
    parentalRestrictions: { interactionAllowed: true, knowledgeAllowed: true, blockedActivityIds: [], blockedModes: [] },
    safetyAssessment: { status: 'ALLOW' },
  });
  assert.equal(verified.action, 'GREET');
  assert.equal(composeVoice({ decision: verified, ...complete('GREET') }).status, 'SPEAK');
  noAudio(composeVoice({ decision: verified }));
});

test('registered Tunisian and synthetic input packs can produce identical MSA playback plans', () => {
  const registry = createLanguagePackRegistry();
  const syntheticLocale = 'en-x-voicein';
  const synthetic = registry.register({
    manifest: { ...tunisianPack.manifest, id: 'ruby.voice-input-test', locale: syntheticLocale, implementationStatus: 'TEST_ONLY' },
    adapter: {
      normalizeText: (text) => text.toLowerCase(),
      matchesOption: (text, alias) => text === alias.toLowerCase(),
      analyze(text) {
        const languageAnalysis = {
          originalText: text, normalizedText: this.normalizeText(text), assertion: 'UNKNOWN', negationDetected: false,
          subject: 'UNKNOWN', temporalQualifier: null, ambiguity: false, matchedRules: [],
        };
        const intent = languageAnalysis.normalizedText === 'ola' ? 'GREETING' : 'UNKNOWN';
        const intentClassification = { intent, topic: 'SOCIAL', targetSubject: 'UNKNOWN', source: 'RULE',
          needsContext: false, needsClarification: false, evidence: ['test-greeting'] };
        return { languageAnalysis, intentClassification,
          signals: { ...languageAnalysis, ...intentClassification, isStop: false, answerKind: null } };
      },
    },
  });
  const voice = environment([asset('hello-msa', 'GREET', { text: 'مرحبًا.' })],
    [variant('hello-msa', 'GREET', ['hello-msa'])], { outputLocale: 'ar', id: 'ruby.msa-test' });
  const plans = [[tunisianPack.manifest, 'أهلا'], [synthetic.manifest, 'OLA']].map(([languagePack, text]) => {
    const handle = createSession({ sessionId: 'demo', participantId: 'anonymous', now: 0, locale: languagePack.locale, registry });
    const contextResolution = processTurn(handle, text, { now: 1 });
    const { languageAnalysis, intentClassification } = contextResolution;
    const verified = decideInteraction({
      languageAnalysis, intentClassification, contextResolution, session: contextResolution.session,
      languagePack, preTurn: null, activeActivity: null, now: 1, catalog: [], entitlements: {},
      parentalRestrictions: { interactionAllowed: true, knowledgeAllowed: true, blockedActivityIds: [], blockedModes: [] },
      safetyAssessment: { status: 'ALLOW' },
    });
    return composeVoice({ decision: verified, ...voice });
  });
  assert.equal(plans[0].status, 'SPEAK');
  assert.deepEqual(plans[0], plans[1]);
});

test('a future reviewed MSA revision can become the default through host configuration', () => {
  const clip = asset('hello', 'GREET', { text: 'مرحبًا.' });
  const registry = createVoiceRegistry({ defaultPack: pack([clip], [variant('hello', 'GREET', ['hello'])], {
    id: msaVoicePack.id, outputLocale: msaVoicePack.outputLocale, voiceIdentity: msaVoicePack.voiceIdentity,
    version: '1.1.0', implementationStatus: 'PRODUCTION',
  }) });
  assert.equal(registry.select().version, '1.1.0');
  assert.equal(plan('GREET', { registry, availableAudioPaths: [clip.localAudioPath] }).status, 'SPEAK');
});

test('identical recordings cannot masquerade as varied responses under different variant IDs', () => {
  assert.throws(() => environment([asset('hello', 'GREET')], [
    variant('a', 'GREET', ['hello']), variant('b', 'GREET', ['hello']),
  ]), /Duplicate response audio/u);
});

test('frozen input is unchanged and identical input yields identical playback plans', () => {
  const fixture = variantsFor('GREET');
  const input = Object.freeze({
    ...fixture, decision: Object.freeze({ ...decision('GREET'), reasonCodes: Object.freeze(['FIXTURE_DECISION']) }),
    availableAudioPaths: Object.freeze([...fixture.availableAudioPaths]), recentVariantIds: Object.freeze(['first']),
  });
  const first = composeVoice(input);
  assert.deepEqual(first, composeVoice(input));
  assert.deepEqual(input.recentVariantIds, ['first']);
  assert.equal(first.variantId, 'second');
});

test('initial recording catalog covers all speakable keys with exact unapproved MSA drafts', () => {
  const draft = JSON.parse(readFileSync(new URL('../../../docs/ruby_msa_recording_catalog.json', import.meta.url), 'utf8'));
  assert.equal(draft.voicePackId, DEFAULT_VOICE_PACK_ID);
  assert.deepEqual(new Set([...draft.clips.map(({ responseKey }) => responseKey), ...draft.silentResponseKeys]), new Set(RESPONSE_KEYS));
  assert.equal(draft.clips.length, 18);
  for (const row of draft.clips) {
    assert.equal(row.approvalStatus, 'NEEDS_RECORDING');
    assert.equal(row.recorded, undefined);
    assert.match(row.text, /\p{Script=Arabic}/u);
  }
  const plannedAssets = draft.clips.map((row) => ({
    ...row, localAudioPath: `audio/recording-plan/${row.clipId}.mp3`, responseKeys: [row.responseKey],
  }));
  assert.equal(validateVoicePack(pack(plannedAssets, [], { implementationStatus: 'RECORDING_PLAN' })).assets.length, 18);
});
