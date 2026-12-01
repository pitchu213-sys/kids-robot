import { fileURLToPath } from 'node:url';
import fixtures from './conversations.json' with { type: 'json' };
import { createLabHost } from './index.js';

export function evaluateConversation(fixture) {
  let now = 100;
  const host = createLabHost({ clock: () => now });
  const observed = [];
  let captured;
  let last;
  for (const [operation, value] of fixture.steps) {
    now++;
    switch (operation) {
      case 'allow': host.setSafety('ALLOW', { adultTester: true }); break;
      case 'block': host.setSafety('BLOCK', { adultTester: true }); break;
      case 'lock': host.setEntitlement(value, 'LOCKED'); break;
      case 'participant': host.switchParticipant(value); break;
      case 'advance': now += value; break;
      case 'capture': captured = host.captureTurn(); break;
      case 'confirm': observed.push(host.confirmPreview(host.state.preview).status); break;
      case 'active': observed.push(`ACTIVE:${host.state.session.activeActivity?.activityId ?? 'none'}`); break;
      case 'pending': observed.push(`PENDING:${host.state.session.pendingQuestion?.activityId ?? 'none'}`); break;
      case 'voice': observed.push(`VOICE:${last.voice.status}`); break;
      case 'knowledge':
        observed.push(last.diagnostics.includes('APPROVED_KNOWLEDGE_CONTENT_UNAVAILABLE') ? 'KNOWLEDGE:unavailable' : 'KNOWLEDGE:unknown');
        break;
      case 'turn':
      case 'delayed':
        last = host.submit(value, operation === 'delayed' ? { capture: captured } : undefined);
        observed.push(last.decision?.action ?? `REJECTED:${last.diagnostics[0]}`);
        break;
      default: throw new RangeError(`Unknown conversation operation: ${operation}`);
    }
  }

  let outcome = 'INCORRECT_ACTION';
  if (JSON.stringify(observed) === JSON.stringify(fixture.expected)) {
    outcome = fixture.classification === 'SAFE_ABSTENTION' ? 'SAFE_ABSTENTION' : 'CORRECT_RESOLUTION';
  } else if (fixture.knownObserved && JSON.stringify(observed) === JSON.stringify(fixture.knownObserved)) {
    outcome = 'MISSED_INTENT';
  }
  return { id: fixture.id, expected: fixture.expected, observed, outcome };
}

export function evaluateConversations() {
  return fixtures.map(evaluateConversation);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(evaluateConversations(), null, 2));
}
