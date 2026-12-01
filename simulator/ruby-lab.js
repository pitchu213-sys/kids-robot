import { createLabHost } from './engine/integration/index.js';

const host = createLabHost();
const item = (id) => document.getElementById(id);
const rows = [
  ['Original text', 'original'], ['Normalized text', 'normalized'], ['Assertion', 'assertion'],
  ['Negation', 'negation'], ['Subject', 'subject'], ['Intent', 'intent'], ['Topic', 'topic'],
  ['Context resolution', 'resolution'], ['Selected option', 'option'], ['Ambiguity flags', 'ambiguity'],
  ['Decision action', 'action'], ['Response key', 'key'], ['Safety status', 'safety'],
  ['Voice status', 'voice'], ['Reason codes', 'reasons'],
];

for (const [label, key] of rows) {
  const term = document.createElement('dt');
  const value = document.createElement('dd');
  term.textContent = label;
  value.id = `diag-${key}`;
  value.textContent = '—';
  item('diagnostics').append(term, value);
}
for (const { activityId } of host.state.activities) {
  const option = document.createElement('option');
  option.value = option.textContent = activityId;
  item('activity-control').append(option);
}

const notices = {
  TEST_PREVIEW_PRESENTED: 'Text preview confirmed. The simulated question is pending.',
  IMMEDIATE_HOST_STOP: 'Stopped. Pending presentation and activity cleared.',
  SIMULATED_ACTIVITY_CONFIRMED: 'The host confirmed simulated execution.',
  APPROVED_KNOWLEDGE_CONTENT_UNAVAILABLE: 'Approved knowledge content is unavailable.',
  NO_APPROVED_AUDIO_AVAILABLE: 'No approved audio is available.',
};

function showNotice(code) {
  item('notice').textContent = notices[code] ?? code ?? '';
}

function message(text, lab = false) {
  const entry = document.createElement('li');
  entry.textContent = text;
  entry.dir = 'auto';
  if (lab) entry.className = 'lab-message';
  const transcript = item('transcript');
  transcript.append(entry);
  if (transcript.childElementCount > 18) transcript.firstElementChild.remove();
  transcript.scrollTop = transcript.scrollHeight;
}

function renderState() {
  const { session, preview, languagePack, voicePack, safetyStatus, activities } = host.state;
  item('session-id').textContent = session.sessionId;
  item('active-activity').textContent = session.activeActivity?.activityId ?? 'None';
  item('pending-question').textContent = session.pendingQuestion
    ? `${session.pendingQuestion.questionId} · ${session.pendingQuestion.activityId ?? session.pendingQuestion.type}`
    : 'None';
  item('language-pack').textContent = languagePack.locale;
  item('voice-pack').textContent = `MSA · ${voicePack.approvedRecordingCount} approved`;
  item('stage-status').textContent = session.activeActivity ? `Simulating ${session.activeActivity.activityId}` : 'Ready for text input';
  item('preview-box').hidden = !preview;
  item('preview-text').textContent = preview?.text ?? '';
  item('confirm').hidden = !preview?.pendingQuestion;
  item('safety').value = safetyStatus;
  const target = activities.find(({ activityId }) => activityId === item('activity-control').value);
  item('entitlement').value = target.entitlement;
  item('parental').checked = target.permitted;
}

function renderMonitor(result) {
  const { context, decision, voice, diagnostics } = result ?? {};
  const language = context?.languageAnalysis;
  const values = {
    original: language?.originalText || '—', normalized: language?.normalizedText || '—',
    assertion: language?.assertion, negation: language ? String(language.negationDetected) : undefined,
    subject: language?.subject, intent: context?.intentClassification.intent, topic: context?.intentClassification.topic,
    resolution: context ? `${context.resolutionStatus} · ${context.resolvedIntent}` : undefined,
    option: context?.selectedOptionId, ambiguity: context?.ambiguityFlags.join(', ') || 'None',
    action: decision?.action, key: decision?.responseKey, safety: decision?.safetyStatus,
    voice: voice?.status, reasons: [...new Set([...(decision?.reasonCodes ?? []), ...(context?.evidence ?? []),
      ...(voice?.reasonCodes ?? []), ...(diagnostics ?? [])])].join(' · '),
  };
  for (const [, key] of rows) item(`diag-${key}`).textContent = result ? values[key] || '—' : '—';
  item('monitor-status').textContent = !result ? 'Waiting' : result.status === 'REJECTED' ? 'Rejected' : context.resolutionStatus;
  const hint = decision?.presentationHint ?? 'NEUTRAL';
  item('expression').textContent = hint;
  item('face').dataset.expression = hint;
}

item('turn-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = item('turn-text');
  if (!input.value.trim()) return;
  const text = input.value;
  input.value = '';
  message(text);
  const turn = host.submit(text);
  if (turn.decision) message(turn.decision.action, true);
  renderMonitor(turn);
  renderState();
  showNotice(turn.execution?.reasonCode ?? turn.diagnostics[0] ?? '');
});

item('confirm').addEventListener('click', () => {
  const confirmation = host.confirmPreview(host.state.preview);
  renderState();
  showNotice(confirmation.reasonCode);
});
item('stop').addEventListener('click', () => {
  const stopped = host.stop();
  renderState();
  renderMonitor();
  item('monitor-status').textContent = 'Host stop';
  showNotice(stopped.reasonCode);
});
function clearConversation() {
  item('transcript').replaceChildren();
  item('turn-text').value = '';
  item('adult').checked = false;
  item('safety').disabled = true;
  renderMonitor();
  renderState();
  showNotice(null);
}
item('reset').addEventListener('click', () => {
  host.reset();
  clearConversation();
});
item('participant').addEventListener('change', (event) => {
  host.switchParticipant(event.target.value);
  clearConversation();
});
item('adult').addEventListener('change', (event) => {
  item('safety').disabled = !event.target.checked;
  if (!event.target.checked) host.setSafety('UNKNOWN');
  renderState();
});
item('safety').addEventListener('change', (event) => {
  host.setSafety(event.target.value, { adultTester: item('adult').checked });
  renderState();
});
item('activity-control').addEventListener('change', renderState);
item('entitlement').addEventListener('change', (event) => {
  host.setEntitlement(item('activity-control').value, event.target.value);
  renderState();
});
item('parental').addEventListener('change', (event) => {
  host.setActivityPermission(item('activity-control').value, event.target.checked);
  renderState();
});
renderMonitor();
renderState();
showNotice(null);
