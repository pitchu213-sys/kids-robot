import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import fixtures from './conversations.json' with { type: 'json' };
import { evaluateConversation } from './evaluate.mjs';
import { createLabHost, LAB_ACTIVITIES } from './index.js';

function lab() {
  let now = 0;
  const host = createLabHost({ clock: () => now });
  return { host, advance: (ms) => { now += ms; } };
}

const allow = (host) => host.setSafety('ALLOW', { adultTester: true });
function propose(host, text = 'نحب نلعب') {
  allow(host);
  const result = host.submit(text);
  assert.equal(result.decision.action, 'PROPOSE_ACTIVITY');
  return result;
}
function present(host, text) {
  const { preview } = propose(host, text);
  assert.equal(host.confirmPreview(preview).status, 'CONFIRMED');
  return host.state.session.pendingQuestion;
}
function queue(host, text, activity) {
  present(host, activity);
  return host.submit(text ?? 'إي', { autoExecute: false });
}

for (const fixture of fixtures) {
  test(`fixed synthetic conversation ${fixture.id}`, () => {
    const result = evaluateConversation(fixture);
    assert.equal(result.outcome, fixture.classification);
    assert.deepEqual(result.observed, fixture.knownObserved ?? fixture.expected);
  });
}

test('initial state uses registered Tunisian, MSA and unknown safety', () => {
  const { host } = lab();
  assert.equal(host.state.safetyStatus, 'UNKNOWN');
  assert.equal(host.state.languagePack.locale, 'ar-TN');
  assert.equal(host.state.voicePack.id, 'ruby.msa');
  assert.equal(host.state.voicePack.approvedRecordingCount, 0);
  assert.equal(host.state.session.pendingQuestion, null);
  assert.equal(host.state.session.activeActivity, null);
  assert.deepEqual(host.state.activities.map(({ activityId }) => activityId), LAB_ACTIVITIES.map(({ activityId }) => activityId));
});

for (const status of ['ALLOW', 'BLOCK']) {
  test(`selecting synthetic ${status} requires adult confirmation`, () => {
    const { host } = lab();
    assert.throws(() => host.setSafety(status), /Adult tester/u);
    assert.equal(host.state.safetyStatus, 'UNKNOWN');
  });
}
test('invalid synthetic safety input is rejected', () => assert.throws(() => lab().host.setSafety('MAYBE'), /Invalid/u));

for (const [text, activity] of [['نحب نلعب', 'memory-game'], ['نحب نسمع حكاية', 'space-adventure'], ['علمني الحساب', 'counting']]) {
  test(`two presentation paths stay separate for ${activity}`, () => {
    const { host } = lab();
    const result = propose(host, text);
    assert.equal(result.context.languageAnalysis.originalText, text);
    assert.equal(result.context.intentClassification.intent, 'REQUEST_ACTIVITY');
    assert.equal(result.voice.status, 'UNAVAILABLE');
    assert.deepEqual(result.voice.approvedClipIds, []);
    assert.equal(result.voice.pendingQuestion, null);
    assert.equal(result.preview.label, 'TEST PREVIEW');
    assert.equal(result.preview.presentationChannel, 'TEST_PREVIEW');
    assert.equal(result.preview.pendingQuestion.activityId, activity);
    assert.equal(host.state.session.pendingQuestion, null);
    assert.equal(host.confirmPreview(result.preview).status, 'CONFIRMED');
    assert.ok(host.state.session.pendingQuestion.questionRef);
    assert.equal(host.state.session.activeActivity, null);
  });
}

test('confirm does not accept a copied preview', () => {
  const { host } = lab();
  const { preview } = propose(host);
  assert.equal(host.confirmPreview({ ...preview }).reasonCode, 'NO_CURRENT_QUESTION_PREVIEW');
  assert.equal(host.state.session.pendingQuestion, null);
});
test('affirmative reply before confirmation cannot start an activity', () => {
  const { host } = lab();
  const { preview } = propose(host);
  assert.equal(host.submit('إي').decision.action, 'CLARIFY');
  assert.equal(host.confirmPreview(preview).status, 'REJECTED');
  assert.equal(host.state.session.activeActivity, null);
});
test('confirmation consumes the current preview exactly once', () => {
  const { host } = lab();
  const { preview } = propose(host);
  host.confirmPreview(preview);
  assert.equal(host.confirmPreview(preview).status, 'REJECTED');
});
test('greeting previews contain no registrable prompt', () => {
  const { host } = lab();
  allow(host);
  const result = host.submit('عسلامة');
  assert.equal(result.preview.label, 'TEST PREVIEW');
  assert.equal(result.preview.pendingQuestion, null);
  assert.equal(host.confirmPreview(result.preview).status, 'REJECTED');
});
test('stale or expired preview cannot register a question at the boundary', () => {
  const { host, advance } = lab();
  const { preview } = propose(host);
  advance(120_000);
  assert.equal(host.confirmPreview(preview).reasonCode, 'PREVIEW_EXPIRED');
  assert.equal(host.state.session.pendingQuestion, null);
});
test('preview confirmation rechecks the current safety assessment', () => {
  const { host } = lab();
  const { preview } = propose(host);
  host.setSafety('BLOCK', { adultTester: true });
  assert.equal(host.confirmPreview(preview).reasonCode, 'SIMULATED_PRESENTATION_SAFETY_NOT_ALLOWED');
});
for (const status of ['LOCKED', 'UNKNOWN']) {
  test(`preview rechecks current ${status} entitlement`, () => {
    const { host } = lab();
    const { preview } = propose(host);
    host.setEntitlement('memory-game', status);
    assert.equal(host.confirmPreview(preview).reasonCode, 'ACTIVITY_ACCESS_CHANGED');
  });
}
test('preview rechecks parental permission', () => {
  const { host } = lab();
  const { preview } = propose(host);
  host.setActivityPermission('memory-game', false);
  assert.equal(host.confirmPreview(preview).reasonCode, 'ACTIVITY_ACCESS_CHANGED');
});

test('deferred simulation exposes decision before host confirms actual state', () => {
  const { host } = lab();
  const turn = queue(host);
  assert.equal(turn.decision.action, 'REQUEST_ACTIVITY_START');
  assert.equal(turn.execution, null);
  assert.equal(host.state.session.activeActivity, null);
  assert.equal(host.execute(turn).status, 'EXECUTED');
  assert.equal(host.state.session.activeActivity.activityId, 'memory-game');
});
test('atomic claim yields one immutable execution receipt for duplicate requests', async () => {
  const { host } = lab();
  const turn = queue(host);
  const [first, second] = await Promise.all([Promise.resolve().then(() => host.execute(turn)), Promise.resolve().then(() => host.execute(turn))]);
  assert.equal(first.status, 'EXECUTED');
  assert.equal(first, second);
});
test('auto-execution uses the same idempotent receipt', () => {
  const { host } = lab();
  present(host);
  const turn = host.submit('إي');
  assert.equal(turn.execution, host.execute(turn));
});
test('fabricated or copied execution inputs cannot be claimed', () => {
  const { host } = lab();
  assert.equal(host.execute({ ...queue(host) }).reasonCode, 'STALE_OR_UNKNOWN_AUTHORIZATION');
  assert.equal(host.state.session.activeActivity, null);
});
for (const [change, expected] of [
  [(host) => host.setSafety('UNKNOWN'), 'CURRENT_SAFETY_NOT_ALLOWED'],
  [(host) => host.setSafety('BLOCK', { adultTester: true }), 'CURRENT_SAFETY_NOT_ALLOWED'],
  [(host) => host.setEntitlement('memory-game', 'LOCKED'), 'ACTIVITY_ACCESS_CHANGED'],
  [(host) => host.setEntitlement('memory-game', 'UNKNOWN'), 'ACTIVITY_ACCESS_CHANGED'],
  [(host) => host.setActivityPermission('memory-game', false), 'ACTIVITY_ACCESS_CHANGED'],
  [(host) => host.reset(), 'STALE_OR_UNKNOWN_AUTHORIZATION'],
  [(host) => host.switchParticipant('tester-b'), 'STALE_OR_UNKNOWN_AUTHORIZATION'],
  [(host) => host.stop(), 'STALE_OR_UNKNOWN_AUTHORIZATION'],
  [(host) => host.submit('عسلامة'), 'STALE_OR_UNKNOWN_AUTHORIZATION'],
]) {
  test(`queued authorization rechecks ${change.toString()}`, () => {
    const { host } = lab();
    const turn = queue(host);
    change(host);
    assert.equal(host.execute(turn).reasonCode, expected);
    assert.equal(host.state.session.activeActivity, null);
  });
}
test('queued authorization expires even when its context resolution was valid earlier', () => {
  const { host, advance } = lab();
  const turn = queue(host);
  advance(120_000);
  assert.equal(host.execute(turn).reasonCode, 'AUTHORIZATION_EXPIRED_OR_CONSUMED');
});
test('an old authorization cannot start a replacement after another proposal', () => {
  const { host } = lab();
  const turn = queue(host);
  present(host, 'نحب نسمع حكاية');
  assert.equal(host.execute(turn).status, 'REJECTED');
  assert.equal(host.submit('إي').execution.activityId, 'space-adventure');
});
test('a capture taken before a question exists cannot answer that question', () => {
  const { host } = lab();
  const capture = host.captureTurn();
  present(host);
  const result = host.submit('إي', { capture });
  assert.deepEqual(result.diagnostics, ['CAPTURE_PREDATES_CURRENT_PROMPT']);
  assert.equal(host.state.session.activeActivity, null);
});
test('a turn capture is single use', () => {
  const { host } = lab();
  const capture = host.captureTurn();
  host.submit('عسلامة', { capture });
  assert.deepEqual(host.submit('إي', { capture }).diagnostics, ['UNKNOWN_OR_USED_TURN_CAPTURE']);
});
test('captures cannot cross host instances', () => {
  const first = lab().host;
  const second = lab().host;
  assert.deepEqual(second.submit('إي', { capture: first.captureTurn() }).diagnostics, ['UNKNOWN_OR_USED_TURN_CAPTURE']);
});
test('captured answer after a consumed question goes through stale context handling', () => {
  const { host } = lab();
  present(host);
  const capture = host.captureTurn();
  host.submit('إي');
  const old = host.submit('إي', { capture });
  assert.equal(old.decision.action, 'CLARIFY');
  assert.ok(old.context.ambiguityFlags.includes('STALE_QUESTION_REF'));
});
test('independent hosts do not share activity state or guard settings', () => {
  const first = lab().host;
  const second = lab().host;
  present(first);
  first.submit('إي');
  assert.equal(first.state.session.activeActivity.activityId, 'memory-game');
  assert.equal(second.state.session.activeActivity, null);
  assert.equal(second.state.safetyStatus, 'UNKNOWN');
});

for (const status of ['ALLOW', 'BLOCK', 'UNKNOWN']) {
  test(`host Stop clears activity, preview and captures under ${status}`, () => {
    const { host } = lab();
    present(host);
    host.submit('إي');
    const { preview } = propose(host, 'نحب نسمع حكاية');
    const capture = host.captureTurn();
    host.setSafety(status, { adultTester: true });
    assert.equal(host.stop().status, 'STOPPED');
    assert.equal(host.state.session.activeActivity, null);
    assert.equal(host.state.preview, null);
    assert.equal(host.state.session.pendingQuestion, null);
    assert.equal(host.confirmPreview(preview).status, 'REJECTED');
    assert.equal(host.submit('إي', { capture }).status, 'REJECTED');
  });
}
for (const text of ['براكة', 'اسكت يا روبي', 'وقف الحكاية']) {
  test(`recognized ${text} stops even with blocked safety and silent voice`, () => {
    const { host } = lab();
    present(host);
    host.submit('إي');
    host.setSafety('BLOCK', { adultTester: true });
    const result = host.submit(text);
    assert.equal(result.decision.action, 'STOP_ACTIVITY');
    assert.equal(result.voice.status, 'SILENT');
    assert.equal(result.execution.status, 'STOPPED');
    assert.equal(host.state.session.activeActivity, null);
  });
}
test('negated stop does not clear an active simulation', () => {
  const { host } = lab();
  present(host);
  host.submit('إي');
  assert.notEqual(host.submit('ما توقفش').decision.action, 'STOP_ACTIVITY');
  assert.equal(host.state.session.activeActivity.activityId, 'memory-game');
});
test('participant switch clears in-memory context and sets safety back to UNKNOWN', () => {
  const { host } = lab();
  present(host);
  host.switchParticipant('tester-b');
  assert.deepEqual(host.state.session.recentTurns, []);
  assert.equal(host.state.session.pendingQuestion, null);
  assert.equal(host.state.safetyStatus, 'UNKNOWN');
});
test('participant switch does not carry entitlement or permission fixtures across sessions', () => {
  const { host } = lab();
  host.setEntitlement('memory-game', 'LOCKED');
  host.setActivityPermission('counting', false);
  host.switchParticipant('tester-b');
  assert.ok(host.state.activities.every(({ entitlement, permitted }) => entitlement === 'UNLOCKED' && permitted));
});
test('reset invalidates old capture even under the same participant ID', () => {
  const { host } = lab();
  present(host);
  const capture = host.captureTurn();
  const oldSession = host.state.session.sessionId;
  host.reset();
  assert.notEqual(host.state.session.sessionId, oldSession);
  assert.equal(host.submit('إي', { capture }).diagnostics[0], 'STALE_SESSION_CAPTURE');
});
test('the browser entry permits only same-origin resources and no media', () => {
  const html = readFileSync(new URL('../../ruby-lab.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../../ruby-lab.js', import.meta.url), 'utf8');
  assert.match(html, /default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'/u);
  assert.match(html, /media-src 'none'/u);
  assert.doesNotMatch(html + js, /https?:\/\/|getUserMedia|localStorage|speechSynthesis|\bfetch\s*\(/u);
});
test('the runtime lab modules perform no network, audio or persistent storage calls', () => {
  const root = new URL('.', import.meta.url);
  for (const name of readdirSync(root).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const source = readFileSync(new URL(name, root), 'utf8');
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|\bAudio\s*\(|getUserMedia|localStorage|indexedDB|speechSynthesis/u);
  }
});
