import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyIntent } from '../intent/index.js';
import { analyzeText } from '../language/index.js';
import {
  createSession, DEFAULT_POLICY, endSession, processTurn, registerPrompt, setActiveActivity, tunisianAdapter,
} from './index.js';

const create = (options = {}) => createSession({ sessionId: 's1', participantId: 'p1', now: 0, ...options });
const turn = (session, text, now = 2, options = {}) => processTurn(session, text, { now, ...options });

function proposal(session, topic = 'PLAY', now = 1, prompt = {}) {
  return registerPrompt(session, {
    presented: true, questionId: 'q1', type: 'YES_NO', topic, purpose: 'ACTIVITY_PROPOSAL', activityId: 'activity-1',
    ...prompt,
  }, { now });
}

const space = { optionId: 'SPACE', aliases: ['الفضاء', 'فضاء'] };
const animals = { optionId: 'ANIMALS', aliases: ['الحيوانات', 'حيوانات'] };

function question(session, type, prompt = {}, now = 1) {
  return registerPrompt(session, {
    presented: true, questionId: 'q1', type, topic: 'LEARNING', purpose: 'EDUCATION',
    options: type === 'CHOICE' ? [space, animals] : [], ...prompt,
  }, { now });
}

const answerCases = [
  ['إي', 'ACCEPT_ACTIVITY', 'AFFIRMATIVE'],
  ['إييه!', 'ACCEPT_ACTIVITY', 'AFFIRMATIVE'],
  ['بالطبيعة', 'ACCEPT_ACTIVITY', 'AFFIRMATIVE'],
  ['أكيد', 'ACCEPT_ACTIVITY', 'AFFIRMATIVE'],
  ['نعم!', 'ACCEPT_ACTIVITY', 'AFFIRMATIVE'],
  ['أجل', 'ACCEPT_ACTIVITY', 'AFFIRMATIVE'],
  ['طبعًا', 'ACCEPT_ACTIVITY', 'AFFIRMATIVE'],
  ['لا', 'REFUSE', 'NEGATIVE'],
  ['كلا', 'REFUSE', 'NEGATIVE'],
  ['كلا!', 'REFUSE', 'NEGATIVE'],
  ['موش توة', 'POSTPONE', 'POSTPONE'],
  ['توة لا', 'POSTPONE', 'POSTPONE'],
  ['ليس الآن', 'POSTPONE', 'POSTPONE'],
  ['خليها لوقت آخر', 'POSTPONE', 'POSTPONE'],
];

for (const [text, intent, answer] of answerCases) {
  test(`resolve contextual ${text} against the presented proposal`, () => {
    const session = create();
    proposal(session, 'STORY');
    const result = turn(session, text);
    assert.equal(result.resolutionStatus, 'RESOLVED');
    assert.equal(result.resolvedIntent, intent);
    assert.equal(result.resolvedTopic, 'STORY');
    assert.equal(result.resolvedAnswer, answer);
    assert.equal(result.relatedQuestionId, 'q1');
    assert.equal(result.session.pendingQuestion, null);
    assert.equal(result.session.activeActivity, null);
    assert.equal(result.session.declinedActivities.length, intent === 'REFUSE' ? 1 : 0);
    assert.equal(result.session.deferredActivities.length, intent === 'POSTPONE' ? 1 : 0);
    assert.deepEqual(result.languageAnalysis, analyzeText(text));
    assert.deepEqual(result.intentClassification, classifyIntent(text));
  });
}

for (const text of ['إي', 'لا', 'بالطبيعة', 'يمكن', 'ما نعرفش', 'توة لا', 'مش توة']) {
  test(`no prompt leaves ${text} without a target`, () => {
    const result = turn(create(), text);
    assert.equal(result.resolutionStatus, 'UNRESOLVED');
    assert.equal(result.resolvedTopic, 'UNKNOWN');
    assert.equal(result.relatedQuestionId, null);
    assert.ok(result.ambiguityFlags.includes('MISSING_QUESTION'));
    assert.equal(result.session.activeActivity, null);
  });
}

for (const [text, kind] of [
  ['يمكن', 'UNCERTAIN'], ['ربما', 'UNCERTAIN'], ['أنا مش متأكد', 'UNCERTAIN'],
  ['مانعرفش', 'UNKNOWN'], ['لا أعرف', 'UNKNOWN'], ['ما عنديش فكرة', 'UNKNOWN'],
]) {
  test(`non-decisive answer ${text} keeps the proposal available`, () => {
    const session = create();
    proposal(session);
    const result = turn(session, text);
    assert.equal(result.resolutionStatus, 'UNRESOLVED');
    assert.equal(result.resolvedAnswer, kind);
    assert.equal(result.session.pendingQuestion.questionId, 'q1');
    assert.deepEqual(result.session.declinedActivities, []);
    assert.equal(turn(session, 'إي', 3).resolvedIntent, 'ACCEPT_ACTIVITY');
  });
}

for (const [text, optionId] of [['الفضاء', 'SPACE'], ['فَضاء', 'SPACE'], ['الفضاء!', 'SPACE'], ['الحيوانات', 'ANIMALS'], ['حيوانات', 'ANIMALS']]) {
  test(`choice matches exact normalized alias ${text}`, () => {
    const session = create();
    question(session, 'CHOICE');
    const result = turn(session, text);
    assert.equal(result.resolutionStatus, 'RESOLVED');
    assert.equal(result.selectedOptionId, optionId);
    assert.equal(result.resolvedAnswer, text);
    assert.equal(result.session.pendingQuestion, null);
    assert.equal(turn(session, text, 3).selectedOptionId, null);
  });
}

for (const text of ['إي', 'لا', 'أجل', 'ربما', 'الفضاء؟', 'موش الفضاء', 'الفضاء ولا الحيوانات', 'فضا']) {
  test(`choice rejects non-selection ${text}`, () => {
    const session = create();
    question(session, 'CHOICE');
    const result = turn(session, text);
    assert.equal(result.resolutionStatus, 'UNRESOLVED');
    assert.equal(result.selectedOptionId, null);
    assert.equal(result.session.pendingQuestion.questionId, 'q1');
  });
}

for (const text of ['براكة', 'براكة يا روبي', 'اسكت يا روبي', 'وقّف الحكاية!', 'وقف توة', 'كف عن الكلام', 'ما عادش تحكي']) {
  test(`direct stop ${text} wins over pending context`, () => {
    const session = create();
    setActiveActivity(session, { activityId: 'story-2', topic: 'STORY' }, { now: 0 });
    proposal(session, 'STORY');
    const result = turn(session, text, 2, { questionId: 'stale' });
    assert.equal(result.resolutionStatus, 'RESOLVED');
    assert.equal(result.resolvedIntent, 'STOP');
    assert.equal(result.session.pendingQuestion, null);
    assert.deepEqual(result.ambiguityFlags, []);
    assert.equal(result.session.activeActivity.activityId, 'story-2');
    assert.equal(setActiveActivity(session, null, { now: 3 }).activeActivity, null);
  });
}

for (const text of ['ما توقفش', 'لا تتوقف', 'براكة؟', 'اسكت يا روبي؟', '«براكة يا روبي»', 'قال اسكت يا روبي', 'ما قالش وقف الحكاية', 'هل توقف الحكاية؟']) {
  test(`indirect or negated stop ${text} produces no stop signal`, () => {
    const session = create();
    proposal(session);
    const result = turn(session, text);
    assert.notEqual(result.resolvedIntent, 'STOP');
    assert.notEqual(result.resolvedIntent, 'ACCEPT_ACTIVITY');
  });
}

for (const text of ['أربعة', 'جوابي هو سبعة', '  ماشي للمدرسة  ', 'في الحديقة 🌱', 'هو ليس سعيد']) {
  test(`OPEN preserves the ungraded answer ${text}`, () => {
    const session = create();
    question(session, 'OPEN');
    const result = turn(session, text);
    assert.equal(result.resolutionStatus, 'RESOLVED');
    assert.equal(result.resolvedAnswer, text);
    assert.equal(result.resolvedIntent, 'ANSWER');
    assert.equal(result.session.pendingQuestion, null);
  });
}

test('the same agreement targets the most recent proposal only', () => {
  const session = create();
  proposal(session, 'PLAY');
  assert.equal(turn(session, 'إي').resolvedTopic, 'PLAY');
  proposal(session, 'STORY', 3, { questionId: 'q2' });
  const result = turn(session, 'إي', 4);
  assert.equal(result.resolvedTopic, 'STORY');
  assert.equal(result.relatedQuestionId, 'q2');
  assert.equal(result.session.activeActivity, null);
});

test('a direct request and a contextual acceptance both require host start confirmation', () => {
  const session = create();
  assert.equal(turn(session, 'نحب نلعب', 1).session.activeActivity, null);
  proposal(session, 'PLAY', 2);
  assert.equal(turn(session, 'إي', 3).session.activeActivity, null);
  assert.equal(setActiveActivity(session, { activityId: 'confirmed', topic: 'PLAY' }, { now: 4 }).activeActivity.activityId, 'confirmed');
});

test('a same-topic explicit self-refusal consumes a proposal and records its activity', () => {
  const session = create();
  proposal(session, 'PLAY');
  const result = turn(session, 'مانحبش نلعب');
  assert.equal(result.resolvedIntent, 'REFUSE');
  assert.deepEqual(result.session.declinedActivities, [{ activityId: 'activity-1', topic: 'PLAY', questionId: 'q1', at: 2 }]);
});

test('a refusal about untracked food does not decline a play proposal', () => {
  const session = create();
  proposal(session, 'PLAY');
  const result = turn(session, 'ما نحبش ناكل');
  assert.equal(result.resolutionStatus, 'NOT_APPLICABLE');
  assert.equal(result.session.pendingQuestion.questionId, 'q1');
  assert.deepEqual(result.session.declinedActivities, []);
});

test('third-person refusal leaves the speaker proposal and history intact', () => {
  const session = create();
  proposal(session, 'PLAY');
  const result = turn(session, 'صاحبي ما يحبش يلعب');
  assert.equal(result.resolvedIntent, 'SHARE_INFORMATION');
  assert.equal(result.languageAnalysis.subject, 'OTHER');
  assert.equal(result.session.pendingQuestion.questionId, 'q1');
  assert.deepEqual(result.session.declinedActivities, []);
  assert.equal(turn(session, 'إي', 3).resolvedIntent, 'ACCEPT_ACTIVITY');
});

test('ambiguous willingness cannot start or accept activities', () => {
  const session = create();
  proposal(session);
  const result = turn(session, 'نحب نلعب؟');
  assert.equal(result.resolutionStatus, 'UNRESOLVED');
  assert.ok(result.ambiguityFlags.includes('LANGUAGE_AMBIGUITY'));
  assert.equal(result.session.activeActivity, null);
});

test('explicit activity postponement is retained despite original mixed analysis', () => {
  const session = create();
  proposal(session);
  const result = turn(session, 'نحب نلعب أما موش توة');
  assert.equal(result.languageAnalysis.assertion, 'MIXED');
  assert.equal(result.resolvedIntent, 'POSTPONE');
  assert.ok(result.ambiguityFlags.includes('LANGUAGE_AMBIGUITY'));
  assert.equal(result.session.deferredActivities[0].activityId, 'activity-1');
});

test('unrelated explicit postponement invalidates a proposal without deferring it', () => {
  const session = create();
  proposal(session, 'STORY');
  const result = turn(session, 'نحب نلعب أما موش توة');
  assert.equal(result.resolvedTopic, 'PLAY');
  assert.equal(result.relatedQuestionId, null);
  assert.deepEqual(result.session.deferredActivities, []);
  assert.equal(result.session.pendingQuestion, null);
});

test('clear topic change invalidates an incompatible proposal', () => {
  const session = create();
  proposal(session);
  const result = turn(session, 'نحب نسمع حكاية');
  assert.equal(result.session.currentTopic, 'STORY');
  assert.equal(result.session.pendingQuestion, null);
  assert.equal(turn(session, 'إي', 3).resolutionStatus, 'UNRESOLVED');
});

test('a switch to an explicit question invalidates unrelated context', () => {
  const session = create();
  proposal(session);
  assert.equal(turn(session, 'علاش السماء زرقاء').session.pendingQuestion, null);
});

test('a same-topic request leaves the current pending question intact', () => {
  const session = create();
  proposal(session);
  assert.equal(turn(session, 'نحب نلعب').session.pendingQuestion.questionId, 'q1');
});

test('an ordinary YES_NO question resolves as an answer with no disposition', () => {
  const session = create();
  question(session, 'YES_NO');
  const result = turn(session, 'لا');
  assert.equal(result.resolvedIntent, 'ANSWER');
  assert.equal(result.resolvedAnswer, 'NEGATIVE');
  assert.deepEqual(result.session.declinedActivities, []);
});

test('a bare affirmative cannot select even an option with that alias', () => {
  const session = create();
  question(session, 'CHOICE', { options: [{ optionId: 'YES', aliases: ['إي'] }, animals] });
  const result = turn(session, 'إي');
  assert.equal(result.selectedOptionId, null);
  assert.ok(result.ambiguityFlags.includes('OPTION_REQUIRED'));
});

test('overlapping normalized aliases on different options stay unresolved', () => {
  const session = create();
  question(session, 'CHOICE', { options: [space, { optionId: 'OTHER', aliases: ['الفَضَاء'] }] });
  const result = turn(session, 'الفضاء');
  assert.equal(result.selectedOptionId, null);
  assert.ok(result.ambiguityFlags.includes('AMBIGUOUS_OPTION'));
  assert.equal(result.session.pendingQuestion.questionId, 'q1');
});

test('multiple aliases on the same option count as a single option match', () => {
  const session = create();
  question(session, 'CHOICE', { options: [{ optionId: 'SPACE', aliases: ['فضاء', 'فَضاء'] }, animals] });
  assert.equal(turn(session, 'فضاء').selectedOptionId, 'SPACE');
});

test('an unconfirmed presentation never registers or appears in memory', () => {
  const session = create();
  assert.throws(() => proposal(session, 'PLAY', 1, { presented: false, text: 'host draft' }), /confirmed/u);
  assert.equal(session.state.pendingQuestion, null);
  assert.deepEqual(session.state.recentTurns, []);
});

test('new prompts invalidate prior prompts and reject turns tagged with the old ID', () => {
  const session = create();
  proposal(session);
  proposal(session, 'STORY', 2, { questionId: 'q2' });
  const stale = turn(session, 'إي', 3, { questionId: 'q1' });
  assert.equal(stale.resolutionStatus, 'UNRESOLVED');
  assert.ok(stale.ambiguityFlags.includes('STALE_QUESTION_ID'));
  assert.equal(stale.session.pendingQuestion.questionId, 'q2');
  assert.equal(turn(session, 'إي', 4, { questionId: 'q2' }).resolvedTopic, 'STORY');
});

test('a consumed question cannot answer again or be re-registered in its epoch', () => {
  const session = create();
  proposal(session);
  assert.equal(turn(session, 'إي').resolvedIntent, 'ACCEPT_ACTIVITY');
  assert.equal(turn(session, 'إي', 3).resolvedIntent, 'UNKNOWN');
  assert.throws(() => proposal(session, 'PLAY', 4), /already been presented/u);
});

test('a question expires at the exact default timeout', () => {
  const session = create();
  proposal(session);
  const result = turn(session, 'إي', 120_001);
  assert.equal(result.resolutionStatus, 'UNRESOLVED');
  assert.ok(result.evidence.includes('question-expired'));
  assert.equal(result.session.pendingQuestion, null);
  assert.throws(() => proposal(session, 'PLAY', 120_002), /already been presented/u);
});

test('one millisecond before the default timeout the question remains valid', () => {
  const session = create();
  proposal(session);
  assert.equal(turn(session, 'إي', 120_000).resolvedIntent, 'ACCEPT_ACTIVITY');
});

test('an earlier host-specified expiry is honored', () => {
  const session = create();
  proposal(session, 'PLAY', 1, { expiresAt: 10 });
  assert.equal(turn(session, 'إي', 10).resolvedIntent, 'UNKNOWN');
});

test('a compatible active activity does not invalidate the pending prompt', () => {
  const session = create();
  proposal(session, 'PLAY');
  assert.equal(setActiveActivity(session, { activityId: 'game', topic: 'PLAY' }, { now: 2 }).pendingQuestion.questionId, 'q1');
});

test('a newly confirmed incompatible activity invalidates the pending prompt', () => {
  const session = create();
  proposal(session, 'PLAY');
  assert.equal(setActiveActivity(session, { activityId: 'story', topic: 'STORY' }, { now: 2 }).pendingQuestion, null);
});

test('interleaving independent sessions with overlapping prompt IDs does not mix state', async () => {
  const first = create();
  const second = create({ sessionId: 's2', participantId: 'p2' });
  proposal(first, 'PLAY');
  proposal(second, 'STORY');
  const [a, b] = await Promise.all([
    Promise.resolve().then(() => turn(first, 'إي')),
    Promise.resolve().then(() => turn(second, 'لا')),
  ]);
  assert.equal(a.session.participantId, 'p1');
  assert.equal(a.resolvedTopic, 'PLAY');
  assert.equal(b.session.participantId, 'p2');
  assert.equal(b.resolvedTopic, 'STORY');
  assert.deepEqual(a.session.declinedActivities, []);
  assert.equal(b.session.declinedActivities.length, 1);
});

test('participant change clears all temporary state and does not resurrect it on return', () => {
  const session = create();
  proposal(session);
  turn(session, 'لا');
  proposal(session, 'PLAY', 3, { questionId: 'q2' });
  setActiveActivity(session, { activityId: 'played', topic: 'PLAY' }, { now: 4 });
  const changed = turn(session, 'إي', 5, { participantId: 'p2', questionId: 'q2' });
  assert.ok(changed.evidence.includes('participant-changed'));
  assert.equal(changed.session.participantId, 'p2');
  assert.equal(changed.session.pendingQuestion, null);
  assert.equal(changed.session.activeActivity, null);
  assert.equal(changed.session.currentTopic, 'UNKNOWN');
  assert.deepEqual(changed.session.declinedActivities, []);
  assert.deepEqual(changed.session.recentTurns.map(({ text }) => text), ['إي']);
  assert.equal(turn(session, 'إي', 6, { participantId: 'p1' }).resolvedIntent, 'UNKNOWN');
});

test('host operations can reject a misrouted participant event', () => {
  const session = create();
  const prompt = { ...proposal(session).pendingQuestion, presented: true, questionId: 'q2' };
  assert.throws(() => registerPrompt(session, prompt, { now: 2, participantId: 'p2' }), /participant/u);
  assert.throws(() => setActiveActivity(session, null, { now: 2, participantId: 'p2' }), /participant/u);
  assert.equal(session.state.pendingQuestion.questionId, 'q1');
});

test('inactivity clears history, question and active activity at the boundary', () => {
  const session = create();
  proposal(session);
  turn(session, 'توة لا');
  proposal(session, 'PLAY', 3, { questionId: 'q2' });
  setActiveActivity(session, { activityId: 'game', topic: 'PLAY' }, { now: 4 });
  const result = turn(session, 'إي', 300_004);
  assert.ok(result.evidence.includes('session-expired'));
  assert.equal(result.session.pendingQuestion, null);
  assert.equal(result.session.activeActivity, null);
  assert.deepEqual(result.session.deferredActivities, []);
  assert.equal(result.session.recentTurns.length, 1);
  assert.equal(result.resolvedIntent, 'UNKNOWN');
});

test('host time preceding the last operation is rejected without rewriting state', () => {
  const session = create();
  proposal(session, 'PLAY', 10);
  assert.throws(() => turn(session, 'إي', 9), /nondecreasing/u);
  assert.equal(session.state.pendingQuestion.questionId, 'q1');
  assert.equal(session.state.updatedAt, 10);
});

test('recent history stores only the last six messages across both roles', () => {
  const session = create();
  for (let now = 1; now <= 7; now++) turn(session, `طفل ${now}`, now);
  proposal(session, 'PLAY', 8, { text: 'هل تريد اللعب؟' });
  assert.equal(session.state.recentTurns.length, 6);
  assert.equal(session.state.recentTurns[0].text, 'طفل 3');
  assert.equal(session.state.recentTurns.at(-1).role, 'HOST');
});

test('storage truncates at Unicode code points and returns intact original text', () => {
  const session = create();
  const input = '🧩'.repeat(257);
  const result = turn(session, input);
  assert.equal(result.languageAnalysis.originalText, input);
  assert.equal(result.session.recentTurns[0].text, '🧩'.repeat(256));
});

test('custom message limits also apply to host prompt text', () => {
  const session = create({ policy: { maxRecentMessages: 2, maxStoredCodePoints: 2 } });
  turn(session, 'abc', 1);
  proposal(session, 'PLAY', 2, { text: '🪁🦋🧩' });
  turn(session, 'إي عن شيء', 3);
  assert.deepEqual(session.state.recentTurns.map(({ text }) => text), ['🪁🦋', 'إي']);
});

test('disposition history is capped independently of recent message memory', () => {
  const session = create({ policy: { maxActivityHistory: 1 } });
  proposal(session);
  turn(session, 'لا');
  proposal(session, 'STORY', 3, { questionId: 'q2' });
  turn(session, 'لا', 4);
  assert.deepEqual(session.state.declinedActivities.map(({ questionId }) => questionId), ['q2']);
});

test('bounded prompt IDs refuse new prompts when the replay budget is exhausted', () => {
  const session = create({ policy: { maxPromptsPerSession: 1 } });
  proposal(session);
  turn(session, 'إي');
  assert.throws(() => proposal(session, 'PLAY', 3, { questionId: 'q2' }), /limit reached/u);
  assert.equal(session.state.pendingQuestion, null);
});

test('session termination clears context and the handle cannot be reused', () => {
  const session = create();
  proposal(session, 'PLAY', 1, { text: 'proposed game' });
  const state = endSession(session, { now: 2 });
  assert.equal(state.pendingQuestion, null);
  assert.equal(state.activeActivity, null);
  assert.deepEqual(state.recentTurns, []);
  assert.deepEqual(state.declinedActivities, []);
  assert.throws(() => turn(session, 'إي', 3), /ended/u);
  assert.throws(() => proposal(session, 'PLAY', 3), /ended/u);
});

test('snapshots and registered options are isolated from host mutation', () => {
  const session = create();
  const submitted = [{ optionId: 'SPACE', aliases: ['الفضاء'] }, animals];
  const state = question(session, 'CHOICE', { options: submitted });
  submitted[0].aliases.push('المريخ');
  assert.throws(() => { state.pendingQuestion.options[0].aliases.push('المريخ'); }, TypeError);
  assert.equal(turn(session, 'المريخ').selectedOptionId, null);
  assert.equal(turn(session, 'الفضاء', 3).selectedOptionId, 'SPACE');
});

test('configured policy exposes the approved time and message defaults', () => {
  assert.equal(DEFAULT_POLICY.questionTimeoutMs, 120_000);
  assert.equal(DEFAULT_POLICY.inactivityTimeoutMs, 300_000);
  assert.equal(DEFAULT_POLICY.maxRecentMessages, 6);
  assert.equal(DEFAULT_POLICY.maxStoredCodePoints, 256);
  assert.throws(() => create({ policy: { maxRecentMessages: 0 } }), /Invalid context policy/u);
});

test('invalid question options and invalid expiry are rejected', () => {
  const session = create();
  assert.throws(() => question(session, 'CHOICE', { options: [space] }), /at least two/u);
  assert.throws(() => question(session, 'CHOICE', { options: [space, space] }), /Duplicate/u);
  assert.throws(() => proposal(session, 'PLAY', 1, { expiresAt: 120_002 }), /allowed window/u);
  assert.throws(() => proposal(session, 'UNKNOWN'), /known topic/u);
  assert.equal(session.state.pendingQuestion, null);
});

test('changing locale alone clears context even when the adapter instance stays the same', () => {
  const session = create();
  proposal(session);
  const result = turn(session, 'إي', 2, { locale: 'ar-TN-x-other' });
  assert.ok(result.evidence.includes('language-changed'));
  assert.equal(result.resolvedIntent, 'UNKNOWN');
  assert.equal(result.session.locale, 'ar-TN-x-other');
});

const syntheticAdapter = Object.freeze({
  normalizeText(text) {
    return typeof text === 'string' ? text.trim().toLowerCase().replaceAll('-', ' ') : '';
  },
  matchesOption(normalizedText, alias) {
    return normalizedText === this.normalizeText(alias);
  },
  analyze(text) {
    const normalizedText = this.normalizeText(text);
    const answerKind = {
      yar: 'AFFIRMATIVE', nar: 'NEGATIVE', zul: 'UNKNOWN', ver: 'UNCERTAIN', 'ren later': 'POSTPONE',
    }[normalizedText] ?? null;
    const isStop = normalizedText === 'tek now';
    const intent = isStop ? 'STOP' : answerKind === 'POSTPONE' ? 'POSTPONE' : answerKind ? 'ANSWER' : 'UNKNOWN';
    return {
      languageAnalysis: { dialect: 'synthetic', normalizedText },
      intentClassification: { dialect: 'synthetic', intent },
      signals: {
        intent, normalizedText, answerKind, isStop, topic: 'UNKNOWN', targetSubject: 'UNKNOWN',
        negationDetected: answerKind === 'NEGATIVE', ambiguity: false,
        needsContext: Boolean(answerKind), needsClarification: false,
      },
    };
  },
});

for (const [text, expected, status] of [
  ['YAR', 'ACCEPT_ACTIVITY', 'RESOLVED'], ['nar', 'REFUSE', 'RESOLVED'],
  ['ren-later', 'POSTPONE', 'RESOLVED'], ['zul', 'ANSWER', 'UNRESOLVED'], ['ver', 'ANSWER', 'UNRESOLVED'],
  ['tek-now', 'STOP', 'RESOLVED'], ['not tek-now', 'UNKNOWN', 'UNRESOLVED'], ['إي', 'UNKNOWN', 'UNRESOLVED'],
]) {
  test(`synthetic adapter turn ${text}`, () => {
    const session = create({ locale: 'x-ruby-synthetic', adapter: syntheticAdapter });
    proposal(session);
    const result = turn(session, text);
    assert.equal(result.resolvedIntent, expected);
    assert.equal(result.resolutionStatus, status);
    assert.equal(result.languageAnalysis.dialect, 'synthetic');
    assert.equal(result.intentClassification.dialect, 'synthetic');
    assert.equal(result.session.activeActivity, null);
  });
}

test('synthetic adapter controls normalization and option aliases', () => {
  const session = create({ locale: 'x-ruby-synthetic', adapter: syntheticAdapter });
  question(session, 'CHOICE', { options: [
    { optionId: 'MOON', aliases: ['Mi-Ra'] }, { optionId: 'STAR', aliases: ['Vox'] },
  ] });
  assert.equal(turn(session, 'MI RA').selectedOptionId, 'MOON');
});

test('changing only the adapter drops existing context and new prompts use the new adapter', () => {
  const session = create({ adapter: tunisianAdapter });
  proposal(session);
  const changed = turn(session, 'YAR', 2, { adapter: syntheticAdapter });
  assert.equal(changed.resolvedIntent, 'UNKNOWN');
  assert.ok(changed.evidence.includes('language-changed'));
  proposal(session, 'STORY', 3, { questionId: 'q2' });
  assert.equal(turn(session, 'YAR', 4).resolvedTopic, 'STORY');
});

test('the universal resolver does not forward an ambiguous activity request from an adapter', () => {
  const adapter = {
    ...syntheticAdapter,
    analyze(text) {
      const analysis = syntheticAdapter.analyze(text);
      return { ...analysis, signals: { ...analysis.signals, intent: 'REQUEST_ACTIVITY', topic: 'PLAY', ambiguity: true } };
    },
  };
  const session = create({ adapter });
  proposal(session, 'STORY');
  const result = turn(session, 'bex');
  assert.equal(result.resolvedIntent, 'UNKNOWN');
  assert.ok(result.ambiguityFlags.includes('UNRESOLVED_ACTIVITY_REQUEST'));
  assert.equal(result.session.currentTopic, 'STORY');
  assert.equal(result.session.pendingQuestion.questionId, 'q1');
  assert.equal(result.session.activeActivity, null);
});

test('conflicting polarity from an adapter cannot accept a pending proposal', () => {
  const adapter = {
    ...syntheticAdapter,
    analyze(text) {
      const analysis = syntheticAdapter.analyze(text);
      return { ...analysis, signals: { ...analysis.signals, negationDetected: true } };
    },
  };
  const session = create({ adapter });
  proposal(session);
  const result = turn(session, 'YAR');
  assert.equal(result.resolvedIntent, 'UNKNOWN');
  assert.ok(result.ambiguityFlags.includes('CONFLICTING_POLARITY'));
  assert.equal(result.session.pendingQuestion.questionId, 'q1');
});
