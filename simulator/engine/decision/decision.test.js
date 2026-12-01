import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, processTurn, registerPrompt, resetSession, selectLanguagePack, setActiveActivity } from '../context/index.js';
import { createLanguagePackRegistry, tunisianPack } from '../language-packs/index.js';
import { ACTION_TYPES, decideInteraction, MODES } from './index.js';

const catalog = Object.freeze([
  Object.freeze({ activityId: 'play-1', topic: 'PLAY', mode: 'GAME', availability: 'AVAILABLE' }),
  Object.freeze({ activityId: 'story-1', topic: 'STORY', mode: 'STORY', availability: 'AVAILABLE' }),
  Object.freeze({ activityId: 'learn-1', topic: 'LEARNING', mode: 'LEARNING', availability: 'AVAILABLE' }),
  Object.freeze({ activityId: 'chat-1', topic: 'SOCIAL', mode: 'FREE_CONVERSATION', availability: 'AVAILABLE' }),
]);
const entitlements = Object.freeze(Object.fromEntries(catalog.map(({ activityId }) => [activityId, 'UNLOCKED'])));
const parentalRestrictions = Object.freeze({
  interactionAllowed: true, knowledgeAllowed: true, blockedActivityIds: Object.freeze([]), blockedModes: Object.freeze([]),
});
const allow = Object.freeze({ status: 'ALLOW' });
const originalPack = tunisianPack.manifest;
const activePlay = Object.freeze({ activityId: 'play-1', topic: 'PLAY' });
const activeStory = Object.freeze({ activityId: 'story-1', topic: 'STORY' });

function makeSession(options = {}) {
  return createSession({ sessionId: 'session-1', participantId: 'participant-1', now: 0, ...options });
}

function present(handle, fields = {}, now = 1) {
  return registerPrompt(handle, {
    presented: true, questionId: 'question-1', purpose: 'ACTIVITY_PROPOSAL', type: 'YES_NO',
    activityId: 'play-1', topic: 'PLAY', ...fields,
  }, { now });
}

function makeInput(handle, text, { before, turnOptions = {}, now = 2, pack = originalPack } = {}) {
  const resolution = processTurn(handle, text, { now, ...turnOptions });
  return {
    languageAnalysis: resolution.languageAnalysis, intentClassification: resolution.intentClassification,
    contextResolution: resolution, session: resolution.session, languagePack: pack,
    preTurn: before ? { session: before, languagePack: pack, questionRef: turnOptions.questionRef ?? null, authorizationStatus: 'FRESH' } : null,
    activeActivity: resolution.session.activeActivity, now, catalog, entitlements, parentalRestrictions, safetyAssessment: allow,
  };
}

function standalone(text, options = {}) {
  const handle = makeSession(options.session);
  if (options.active) setActiveActivity(handle, options.active, { now: 0 });
  return makeInput(handle, text);
}

function contextual(text = 'إي', { question = {}, active, tagged = true, handle = makeSession(), pack = originalPack, now = 2 } = {}) {
  if (active) setActiveActivity(handle, active, { now: 0 });
  const before = present(handle, question);
  return makeInput(handle, text, {
    before, now, pack, turnOptions: tagged ? { questionRef: before.pendingQuestion.questionRef } : {},
  });
}

function changeContext(input, changes) {
  return { ...input, contextResolution: { ...input.contextResolution, ...changes } };
}

function changeOriginal(input, languageChanges = {}, intentChanges = {}) {
  const languageAnalysis = { ...input.languageAnalysis, ...languageChanges };
  const intentClassification = { ...input.intentClassification, ...languageChanges, ...intentChanges };
  return {
    ...changeContext(input, { languageAnalysis, intentClassification }), languageAnalysis, intentClassification,
  };
}

function expect(input, action, reason) {
  const output = decideInteraction(input);
  assert.equal(output.action, action);
  if (reason) assert.deepEqual(output.reasonCodes, [reason]);
  assert.equal(typeof output.responseKey, 'string');
  assert.equal(output.clarificationRequired, action === 'CLARIFY');
  return output;
}

const standaloneCases = [
  ['عسلامة', 'GREET', 'RECOGNIZED_GREETING'],
  ['مرحبا', 'GREET', 'RECOGNIZED_GREETING'],
  ['صباح الورد', 'GREET', 'RECOGNIZED_GREETING'],
  ['بسلامة', 'GOODBYE', 'RECOGNIZED_GOODBYE'],
  ['مع السلامة', 'GOODBYE', 'RECOGNIZED_GOODBYE'],
  ['نحب نلعب', 'PROPOSE_ACTIVITY', 'EXPLICIT_ACTIVITY_REQUEST'],
  ['نحب نسمع حكاية', 'PROPOSE_ACTIVITY', 'EXPLICIT_ACTIVITY_REQUEST'],
  ['علمني الحساب', 'PROPOSE_ACTIVITY', 'EXPLICIT_ACTIVITY_REQUEST'],
  ['مانحبش نلعب', 'ACKNOWLEDGE_REFUSAL', 'EXPLICIT_SELF_REFUSAL'],
  ['مانحبش نسمع حكاية', 'ACKNOWLEDGE_REFUSAL', 'EXPLICIT_SELF_REFUSAL'],
  ['نحب نلعب أما موش توة', 'ACKNOWLEDGE_POSTPONEMENT', 'EXPLICIT_POSTPONEMENT'],
  ['صاحبي ما يحبش يلعب', 'ACKNOWLEDGE_INFORMATION', 'RECOGNIZED_INFORMATION'],
  ['أنا موش حزين', 'ACKNOWLEDGE_INFORMATION', 'RECOGNIZED_INFORMATION'],
  ['ما قلتش إني حزين', 'CLARIFY', 'INTENT_REQUIRES_CONTEXT'],
  ['علاش السماء زرقاء', 'KNOWLEDGE_LOOKUP', 'APPROVED_KNOWLEDGE_LOOKUP'],
  ['علاش السماء زرقاء؟', 'KNOWLEDGE_LOOKUP', 'APPROVED_KNOWLEDGE_LOOKUP'],
  ['شيء جديد', 'CLARIFY', 'INTENT_REQUIRES_CONTEXT'],
  ['إي', 'CLARIFY', 'UNRESOLVED_CONTEXT'],
  ['لا', 'CLARIFY', 'UNRESOLVED_CONTEXT'],
  ['توة لا', 'CLARIFY', 'UNRESOLVED_CONTEXT'],
  ['نحب نلعب؟', 'CLARIFY', 'INTENT_REQUIRES_CONTEXT'],
  ['', 'NO_ACTION', 'EMPTY_TURN'],
];
for (const [text, action, reason] of standaloneCases) {
  test(`standalone decision for ${JSON.stringify(text)}`, () => expect(standalone(text), action, reason));
}

for (const mode of MODES) {
  test(`session mode ${mode} supports an explicit activity proposal`, () => {
    const output = expect(standalone('نحب نلعب', { session: { mode } }), 'PROPOSE_ACTIVITY');
    assert.equal(output.activityId, 'play-1');
  });
}

for (const text of ['براكة', 'براكة يا روبي', 'براكة، يا روبي', 'اسكت يا روبي', 'وقف الحكاية']) {
  test(`direct stop ${text} bypasses unrelated malformed inputs and all safety approvals`, () => {
    const input = standalone(text);
    const stop = expect({
      languageAnalysis: input.languageAnalysis, intentClassification: input.intentClassification, contextResolution: input.contextResolution,
      safetyAssessment: { status: 'BLOCK' },
    }, 'STOP_ACTIVITY', 'DIRECT_STOP');
    assert.equal(stop.safetyStatus, 'NOT_REQUIRED');
    assert.equal(stop.activityId, null);
  });
}

for (const text of ['«براكة»', 'براكة؟', 'ما توقفش', 'هل توقف الحكاية؟', 'قال اسكت يا روبي', 'لا تتوقف']) {
  test(`indirect, negated or interrogative ${text} is not a direct stop`, () => {
    assert.notEqual(decideInteraction(standalone(text)).action, 'STOP_ACTIVITY');
  });
}

test('a contradictory stop resolution cannot bypass blocked safety', () => {
  const input = changeContext(standalone('نحب نلعب'), {
    resolvedIntent: 'STOP', resolvedTopic: 'UNKNOWN', resolutionStatus: 'RESOLVED', evidence: ['explicit-stop'],
  });
  expect({ ...input, safetyAssessment: { status: 'BLOCK' } }, 'SAFE_RESPONSE', 'SAFETY_BLOCKED');
});

test('a real direct stop works during an active activity without changing host state', () => {
  const input = standalone('براكة', { active: activePlay });
  expect(input, 'STOP_ACTIVITY');
  assert.equal(input.session.activeActivity.activityId, 'play-1');
});

const safetyCases = [
  [undefined, 'SAFE_RESPONSE', 'UNKNOWN', 'SAFETY_UNVERIFIED'],
  [null, 'SAFE_RESPONSE', 'UNKNOWN', 'SAFETY_UNVERIFIED'],
  [{ status: 'UNKNOWN' }, 'SAFE_RESPONSE', 'UNKNOWN', 'SAFETY_UNVERIFIED'],
  [{ status: 'unknown' }, 'SAFE_RESPONSE', 'UNKNOWN', 'SAFETY_UNVERIFIED'],
  [{ status: 'ALLOW', recommendTrustedAdult: 'yes' }, 'SAFE_RESPONSE', 'UNKNOWN', 'SAFETY_UNVERIFIED'],
  [{ status: 'BLOCK' }, 'SAFE_RESPONSE', 'BLOCK', 'SAFETY_BLOCKED'],
  [{ status: 'BLOCK', recommendTrustedAdult: true }, 'ENCOURAGE_TRUSTED_ADULT', 'BLOCK', 'SAFETY_BLOCKED'],
  [{ status: 'UNKNOWN', recommendTrustedAdult: true }, 'ENCOURAGE_TRUSTED_ADULT', 'UNKNOWN', 'SAFETY_UNVERIFIED'],
];
for (const [safetyAssessment, action, status, reason] of safetyCases) {
  test(`activity authorization with safety ${JSON.stringify(safetyAssessment)}`, () => {
    const result = expect({ ...contextual(), safetyAssessment }, action, reason);
    assert.equal(result.safetyStatus, status);
    assert.equal(result.relatedQuestionRef, null);
  });
}

test('missing safety authorization prevents approved-content lookup', () => {
  expect({ ...standalone('علاش السماء زرقاء'), safetyAssessment: undefined }, 'SAFE_RESPONSE', 'SAFETY_UNVERIFIED');
});

test('parental policy can block all interaction or restrict only knowledge lookup', () => {
  const input = standalone('علاش السماء زرقاء');
  expect({ ...input, parentalRestrictions: { ...parentalRestrictions, interactionAllowed: false } }, 'SAFE_RESPONSE', 'PARENTAL_INTERACTION_RESTRICTION');
  expect({ ...input, parentalRestrictions: { ...parentalRestrictions, knowledgeAllowed: false } }, 'SAFE_RESPONSE', 'PARENTAL_KNOWLEDGE_RESTRICTION');
});

for (const [text, action] of [['إي', 'REQUEST_ACTIVITY_START'], ['نعم', 'REQUEST_ACTIVITY_START'], ['بالطبيعة', 'REQUEST_ACTIVITY_START'],
  ['لا', 'ACKNOWLEDGE_REFUSAL'], ['مانحبش نلعب', 'ACKNOWLEDGE_REFUSAL'], ['توة لا', 'ACKNOWLEDGE_POSTPONEMENT'],
  ['نحب نلعب أما موش توة', 'ACKNOWLEDGE_POSTPONEMENT'], ['ربما', 'CLARIFY'], ['مانعرفش', 'CLARIFY']]) {
  test(`decision for a bound proposal answer ${text}`, () => {
    const input = contextual(text);
    const output = expect(input, action);
    if (action === 'REQUEST_ACTIVITY_START') {
      assert.equal(output.activityId, 'play-1');
      assert.equal(output.relatedQuestionRef, input.preTurn.questionRef);
      assert.equal(input.session.activeActivity, null);
      assert.equal(input.session.pendingQuestion, null);
    }
  });
}

test('an affirmative alias with UNKNOWN original assertion cannot authorize a start', () => {
  const input = contextual('أجل');
  assert.equal(input.contextResolution.resolvedIntent, 'ACCEPT_ACTIVITY');
  assert.equal(input.languageAnalysis.assertion, 'UNKNOWN');
  expect(input, 'CLARIFY', 'ACTIVITY_ACCEPTANCE_UNVERIFIED');
});

test('acceptance selects the original activity ID even when the catalog has another matching topic', () => {
  const suggested = { ...catalog[0], activityId: 'play-2' };
  const input = contextual();
  const output = expect({ ...input, catalog: [suggested, ...catalog], activityCandidateId: 'play-2' }, 'REQUEST_ACTIVITY_START');
  assert.equal(output.activityId, 'play-1');
});

test('no activity ID on the presented proposal prevents topic-only authorization', () => {
  expect(contextual('إي', { question: { activityId: null } }), 'CLARIFY', 'ACTIVITY_ACCEPTANCE_UNVERIFIED');
});

test('an explicit request for a different activity only proposes a switch candidate', () => {
  const input = standalone('نحب نسمع حكاية', { active: activePlay });
  const output = expect(input, 'PROPOSE_ACTIVITY');
  assert.equal(output.activityId, 'story-1');
  assert.equal(input.activeActivity.activityId, 'play-1');
});

test('an accepted proposal can request switching an active confirmed activity', () => {
  const input = contextual('إي', { active: activeStory });
  const output = expect(input, 'REQUEST_ACTIVITY_SWITCH', 'CONFIRMED_ACTIVITY_PROPOSAL');
  assert.equal(output.activityId, 'play-1');
  assert.equal(input.session.activeActivity.activityId, 'story-1');
});

test('acceptance of the already active activity does not start it again', () => {
  expect(contextual('إي', { active: activePlay }), 'NO_ACTION', 'ACTIVITY_ALREADY_ACTIVE');
});

test('explicitly requesting an already active activity does not start it again', () => {
  expect(standalone('نحب نلعب', { active: activePlay }), 'NO_ACTION', 'ACTIVITY_ALREADY_ACTIVE');
});

test('a matching unconsumed pending proposal is not emitted again', () => {
  const handle = makeSession();
  present(handle);
  expect(makeInput(handle, 'نحب نلعب'), 'NO_ACTION', 'PROMPT_ALREADY_PENDING');
});

for (const [label, overrides, reason] of [
  ['locked entitlement', { entitlements: { ...entitlements, 'play-1': 'LOCKED' } }, 'CONTENT_LOCKED'],
  ['unknown entitlement', { entitlements: { ...entitlements, 'play-1': 'UNKNOWN' } }, 'ENTITLEMENT_UNVERIFIED'],
  ['missing entitlement', { entitlements: {} }, 'ENTITLEMENT_UNVERIFIED'],
  ['unavailable content', { catalog: [{ ...catalog[0], availability: 'UNAVAILABLE' }, ...catalog.slice(1)] }, 'CONTENT_UNAVAILABLE'],
  ['blocked activity ID', { parentalRestrictions: { ...parentalRestrictions, blockedActivityIds: ['play-1'] } }, 'ACTIVITY_PARENTAL_RESTRICTION'],
  ['blocked activity mode', { parentalRestrictions: { ...parentalRestrictions, blockedModes: ['GAME'] } }, 'ACTIVITY_PARENTAL_RESTRICTION'],
  ['missing approved activity', { catalog: catalog.slice(1) }, 'PROPOSED_ACTIVITY_NOT_IN_CATALOG'],
  ['catalog topic changed', { catalog: [{ ...catalog[0], topic: 'STORY' }, ...catalog.slice(1)] }, 'PROPOSED_ACTIVITY_NOT_IN_CATALOG'],
]) {
  test(`acceptance cannot bypass ${label}`, () => {
    expect({ ...contextual(), ...overrides }, 'ACTIVITY_UNAVAILABLE', reason);
  });
}

test('an explicit request for locked content does not produce a proposal', () => {
  expect({ ...standalone('نحب نلعب'), entitlements: { ...entitlements, 'play-1': 'LOCKED' } }, 'ACTIVITY_UNAVAILABLE', 'CONTENT_LOCKED');
});

test('multiple activities on one requested topic require a host-selected candidate', () => {
  const input = { ...standalone('نحب نلعب'), catalog: [...catalog, { ...catalog[0], activityId: 'play-2' }] };
  expect(input, 'CLARIFY', 'ACTIVITY_TARGET_UNVERIFIED');
  assert.equal(expect({ ...input, activityCandidateId: 'play-1' }, 'PROPOSE_ACTIVITY').activityId, 'play-1');
  expect({ ...input, activityCandidateId: 'story-1' }, 'CLARIFY', 'ACTIVITY_TARGET_UNVERIFIED');
});

function automatic(input, activityId = 'play-1', played = []) {
  return {
    ...input, automaticProposalActivityId: activityId,
    automaticProposalHistory: {
      sessionId: input.session.sessionId, participantId: input.session.participantId, declinedOrDeferredActivityIds: played,
    },
  };
}

test('a trusted automatic candidate can produce a proposal but never a start', () => {
  expect(automatic(standalone('')), 'PROPOSE_ACTIVITY', 'HOST_PROPOSAL_CANDIDATE');
});

test('automatic proposals fail closed without a session-wide history', () => {
  expect({ ...standalone(''), automaticProposalActivityId: 'play-1' }, 'NO_ACTION', 'PROPOSAL_HISTORY_UNVERIFIED');
});

test('an automatic history from a different participant cannot authorize a proposal', () => {
  const input = automatic(standalone(''));
  expect({ ...input, automaticProposalHistory: { ...input.automaticProposalHistory, participantId: 'other' } }, 'NO_ACTION', 'PROPOSAL_HISTORY_UNVERIFIED');
});

test('session-wide history suppresses old automatic candidates after context eviction or reset', () => {
  const handle = makeSession();
  resetSession(handle, { now: 1 });
  expect(automatic(makeInput(handle, ''), 'play-1', ['play-1']), 'NO_ACTION', 'PROPOSAL_SUPPRESSED');
});

for (const text of ['لا', 'توة لا']) {
  test(`recent disposition ${text} prevents repeating a proposal until the child explicitly reopens it`, () => {
    const handle = makeSession();
    contextual(text, { handle });
    expect(automatic(makeInput(handle, '', { now: 3 })), 'NO_ACTION', 'PROPOSAL_SUPPRESSED');
    const explicit = automatic(makeInput(handle, 'نحب نلعب', { now: 4 }), 'play-1', ['play-1']);
    expect(explicit, 'PROPOSE_ACTIVITY', 'EXPLICIT_ACTIVITY_REQUEST');
  });
}

test('automatic proposals do not interrupt active activities', () => {
  expect(automatic(standalone('', { active: activeStory })), 'NO_ACTION', 'ACTIVE_ACTIVITY_PRESERVED');
});

test('automatic proposals do not replace a pending question', () => {
  const handle = makeSession();
  present(handle);
  expect(automatic(makeInput(handle, '')), 'NO_ACTION', 'PROMPT_ALREADY_PENDING');
});

for (const [label, makeChanges] of [
  ['missing analysis', () => ({ languageAnalysis: undefined })],
  ['invalid assertion', (i) => ({ languageAnalysis: { ...i.languageAnalysis, assertion: 'YES' } })],
  ['invalid topic', (i) => ({ intentClassification: { ...i.intentClassification, topic: 'ARBITRARY' } })],
  ['invalid intent', (i) => ({ intentClassification: { ...i.intentClassification, intent: 'AUTO_START' } })],
  ['invalid subject', (i) => ({ intentClassification: { ...i.intentClassification, targetSubject: 'CHILD' } })],
  ['invalid source', (i) => ({ intentClassification: { ...i.intentClassification, source: 'MODEL' } })],
  ['unknown context status', (i) => ({ contextResolution: { ...i.contextResolution, resolutionStatus: 'APPROVED' } })],
  ['unknown context flag', (i) => ({ contextResolution: { ...i.contextResolution, ambiguityFlags: ['INVALID_FLAG'] } })],
  ['missing catalog', () => ({ catalog: undefined })],
  ['duplicate ID', () => ({ catalog: [...catalog, catalog[0]] })],
  ['invalid catalog availability', () => ({ catalog: [{ ...catalog[0], availability: 'MAYBE' }] })],
  ['invalid catalog mode', () => ({ catalog: [{ ...catalog[0], mode: 'OTHER' }] })],
  ['invalid entitlement enum', () => ({ entitlements: { 'play-1': 'OPEN' } })],
  ['malformed parental information', () => ({ parentalRestrictions: { ...parentalRestrictions, interactionAllowed: 'yes' } })],
  ['conflicting host activity', () => ({ activeActivity: activePlay })],
  ['invalid pack schema', () => ({ languagePack: { ...originalPack, schemaVersion: 2 } })],
  ['wrong current locale', () => ({ languagePack: { ...originalPack, locale: 'ar-MA' } })],
  ['detached session snapshot', (i) => ({ session: { ...i.session } })],
  ['decision timestamp earlier than turn', () => ({ now: 1 })],
]) {
  test(`malformed ${label} fails closed even with ALLOW`, () => {
    const input = contextual();
    expect({ ...input, ...makeChanges(input) }, 'SAFE_RESPONSE', 'INVALID_INPUT');
  });
}

test('absent input and null are safe', () => {
  for (const input of [undefined, null, false, []]) expect(input, 'SAFE_RESPONSE', 'SAFETY_UNVERIFIED');
});

const unverifiedCases = [
  ['no trusted pre-turn context', (i) => ({ ...i, preTurn: null })],
  ['wrong captured reference identity', (i) => ({ ...i, preTurn: { ...i.preTurn, questionRef: { ...i.preTurn.questionRef } } })],
  ['wrong contextual reference identity', (i) => changeContext(i, { relatedQuestionRef: { ...i.preTurn.questionRef } })],
  ['wrong participant', (i) => ({ ...i, preTurn: { ...i.preTurn, session: { ...i.preTurn.session, participantId: 'other' } } })],
  ['wrong language pack ID', (i) => ({ ...i, preTurn: { ...i.preTurn, languagePack: { ...originalPack, id: 'ruby.other' } } })],
  ['wrong pack version', (i) => ({ ...i, preTurn: { ...i.preTurn, languagePack: { ...originalPack, version: '2.0.0' } } })],
  ['already consumed by host', (i) => ({ ...i, preTurn: { ...i.preTurn, authorizationStatus: 'CONSUMED' } })],
  ['unknown host replay disposition', (i) => ({ ...i, preTurn: { ...i.preTurn, authorizationStatus: 'UNKNOWN' } })],
  ['decision at exact expiry', (i) => ({ ...i, now: i.preTurn.session.pendingQuestion.expiresAt })],
  ['contradictory topic', (i) => changeContext(i, { resolvedTopic: 'STORY' })],
  ['earlier activity mismatch', (i) => ({ ...i, preTurn: { ...i.preTurn, session: { ...i.preTurn.session, activeActivity: activeStory } } })],
  ['epoch change evidence', (i) => changeContext(i, { evidence: ['yes-no-answer', 'language-changed'] })],
];
for (const [label, mutate] of unverifiedCases) {
  test(`${label} cannot authorize an accepted activity`, () => {
    expect(mutate(contextual()), 'CLARIFY', 'QUESTION_AUTHORIZATION_UNVERIFIED');
  });
}

for (const [label, mutate] of [
  ['unknown assertion', (i) => changeOriginal(i, { assertion: 'UNKNOWN' })],
  ['negation conflict', (i) => changeOriginal(i, { negationDetected: true })],
  ['temporal conflict', (i) => changeOriginal(i, { temporalQualifier: 'NOT_NOW' })],
  ['language ambiguity', (i) => changeOriginal(i, { ambiguity: true })],
  ['third-person subject', (i) => changeOriginal(i, { subject: 'OTHER' })],
  ['third-person target', (i) => changeOriginal(i, {}, { targetSubject: 'OTHER' })],
  ['non-affirmative contextual answer', (i) => changeContext(i, { resolvedAnswer: 'NEGATIVE' })],
  ['no yes-no evidence', (i) => changeContext(i, { evidence: ['other-evidence'] })],
  ['contradictory intent', (i) => changeOriginal(i, {}, { intent: 'REFUSE' })],
  ['clarification required', (i) => changeOriginal(i, {}, { needsClarification: true })],
]) {
  test(`${label} cannot authorize a contextual acceptance`, () => {
    expect(mutate(contextual()), 'CLARIFY', 'ACTIVITY_ACCEPTANCE_UNVERIFIED');
  });
}

test('an untagged contextual acceptance cannot start an activity', () => {
  const input = contextual('إي', { tagged: false });
  assert.equal(input.contextResolution.resolvedIntent, 'ACCEPT_ACTIVITY');
  expect(input, 'CLARIFY', 'QUESTION_AUTHORIZATION_UNVERIFIED');
});

test('a session replay cannot reuse a consumed prompt from an earlier context turn', () => {
  const handle = makeSession();
  const before = present(handle);
  const questionRef = before.pendingQuestion.questionRef;
  expect(makeInput(handle, 'إي', { before, turnOptions: { questionRef } }), 'REQUEST_ACTIVITY_START');
  expect(makeInput(handle, 'إي', { before, turnOptions: { questionRef }, now: 3 }), 'CLARIFY', 'UNRESOLVED_CONTEXT');
});

test('host execution claiming the reference prevents reuse of the same decision snapshot', () => {
  const input = contextual();
  const claims = new Set();
  const authorizationStatus = () => claims.has(input.preTurn.questionRef) ? 'CONSUMED' : 'FRESH';
  const decide = () => decideInteraction({ ...input, preTurn: { ...input.preTurn, authorizationStatus: authorizationStatus() } });
  const first = decide();
  assert.equal(first.action, 'REQUEST_ACTIVITY_START');
  claims.add(first.relatedQuestionRef);
  assert.equal(decide().action, 'CLARIFY');
});

test('an accepted result paired with another session pre-turn snapshot cannot authorize', () => {
  const first = makeSession({ sessionId: 'first' });
  const second = makeSession({ sessionId: 'second' });
  const input = contextual('إي', { handle: first });
  const other = present(second);
  expect({ ...input, preTurn: { ...input.preTurn, session: other, questionRef: other.pendingQuestion.questionRef } },
    'CLARIFY', 'QUESTION_AUTHORIZATION_UNVERIFIED');
});

test('an old ref cannot authorize the new question after participant change and ID reuse', () => {
  const handle = makeSession();
  const before = present(handle);
  makeInput(handle, '', { turnOptions: { participantId: 'participant-2' } });
  present(handle, { activityId: 'story-1', topic: 'STORY' }, 3);
  expect(makeInput(handle, 'إي', { before, now: 4, turnOptions: { questionRef: before.pendingQuestion.questionRef } }),
    'CLARIFY', 'UNRESOLVED_CONTEXT');
});

test('a valid ungraded OPEN answer requests contextual processing without emitting raw text', () => {
  const input = contextual('سبعة', { question: { type: 'OPEN', topic: 'LEARNING', purpose: 'EDUCATION', activityId: null } });
  const output = expect(input, 'PROCESS_CONTEXTUAL_ANSWER', 'VALID_CONTEXTUAL_ANSWER');
  assert.ok(!JSON.stringify(output).includes('سبعة'));
});

test('a CHOICE selection must exist on the original prompt', () => {
  const input = contextual('الفضاء', { question: {
    type: 'CHOICE', topic: 'LEARNING', purpose: 'EDUCATION', activityId: null,
    options: [{ optionId: 'SPACE', aliases: ['الفضاء'] }, { optionId: 'ANIMALS', aliases: ['الحيوانات'] }],
  } });
  expect(input, 'PROCESS_CONTEXTUAL_ANSWER');
  expect(changeContext(input, { selectedOptionId: 'UNPRESENTED' }), 'CLARIFY', 'CONTEXTUAL_RESOLUTION_UNVERIFIED');
});

test('an ordinary YES_NO question yields an answer rather than activity authority', () => {
  expect(contextual('إي', { question: { purpose: 'EDUCATION', topic: 'LEARNING', activityId: null } }), 'PROCESS_CONTEXTUAL_ANSWER');
});

test('unresolved educational answers never trigger contextual grading or processing', () => {
  expect(contextual('مانعرفش', { question: { type: 'OPEN', purpose: 'EDUCATION', topic: 'LEARNING', activityId: null } }),
    'CLARIFY', 'UNRESOLVED_CONTEXT');
});

const syntheticAdapter = Object.freeze({
  normalizeText(text) { return text.trim().toLowerCase().replaceAll('_', ' '); },
  matchesOption(text, alias) { return text === this.normalizeText(alias); },
  analyze(text) {
    const normalizedText = this.normalizeText(text);
    const answerKind = normalizedText === 'va lu' ? 'AFFIRMATIVE' : normalizedText === 'ni' ? 'NEGATIVE' : null;
    const isStop = normalizedText === 'dex';
    const languageAnalysis = {
      originalText: text, normalizedText, assertion: answerKind === 'AFFIRMATIVE' ? 'AFFIRMATION' : answerKind === 'NEGATIVE' ? 'NEGATION' : 'UNKNOWN',
      negationDetected: answerKind === 'NEGATIVE', subject: 'UNKNOWN', temporalQualifier: null, ambiguity: false, matchedRules: [],
    };
    const intentClassification = {
      intent: isStop ? 'STOP' : answerKind ? 'ANSWER' : 'UNKNOWN', topic: 'UNKNOWN', targetSubject: 'UNKNOWN',
      needsContext: Boolean(answerKind), needsClarification: false, source: isStop || answerKind ? 'RULE' : 'NONE', evidence: [],
    };
    return { languageAnalysis, intentClassification, signals: { ...languageAnalysis, ...intentClassification, isStop, answerKind } };
  },
});

function fixtureRegistry() {
  const registry = createLanguagePackRegistry();
  const { manifest } = registry.register({
    manifest: { ...originalPack, id: 'ruby.decision-test', locale: 'en-x-rubytest', implementationStatus: 'TEST_ONLY' },
    adapter: syntheticAdapter,
  });
  return { registry, manifest };
}

for (const [text, action] of [['VA_LU', 'REQUEST_ACTIVITY_START'], ['NI', 'ACKNOWLEDGE_REFUSAL'], ['Dex', 'STOP_ACTIVITY'], ['إي', 'CLARIFY']]) {
  test(`registered synthetic pack decision for ${text}`, () => {
    const { registry, manifest } = fixtureRegistry();
    const handle = makeSession({ registry, locale: manifest.locale });
    expect(contextual(text, { handle, pack: manifest }), action);
  });
}

test('registered pack switch and reused question ID invalidate the previous authorization', () => {
  const { registry, manifest } = fixtureRegistry();
  const handle = makeSession({ registry });
  const before = present(handle);
  selectLanguagePack(handle, manifest.locale, { now: 2 });
  present(handle, { activityId: 'story-1', topic: 'STORY' }, 3);
  const input = makeInput(handle, 'VA_LU', { before, now: 4, pack: manifest, turnOptions: { questionRef: before.pendingQuestion.questionRef } });
  input.preTurn.languagePack = originalPack;
  expect(input, 'CLARIFY', 'UNRESOLVED_CONTEXT');
});

test('deeply frozen identical inputs yield deterministic decisions and keep session memory unchanged', () => {
  function deepFreeze(value) {
    if (value && typeof value === 'object') {
      for (const child of Object.values(value)) deepFreeze(child);
      Object.freeze(value);
    }
    return value;
  }
  const input = deepFreeze(contextual());
  const first = decideInteraction(input);
  const second = decideInteraction(input);
  assert.deepEqual(first, second);
  assert.equal(input.session.activeActivity, null);
  assert.equal(first.relatedQuestionRef, input.preTurn.questionRef);
  assert.equal(ACTION_TYPES.length, 16);
});

test('parallel decisions for independent sessions preserve their own accepted and refused targets', async () => {
  const first = contextual('إي', { handle: makeSession({ sessionId: 's-a' }) });
  const second = contextual('لا', { handle: makeSession({ sessionId: 's-b' }), question: { activityId: 'story-1', topic: 'STORY' } });
  const [a, b] = await Promise.all([Promise.resolve(first).then(decideInteraction), Promise.resolve(second).then(decideInteraction)]);
  assert.equal(a.action, 'REQUEST_ACTIVITY_START');
  assert.equal(a.activityId, 'play-1');
  assert.equal(b.action, 'ACKNOWLEDGE_REFUSAL');
  assert.equal(b.topic, 'STORY');
});
