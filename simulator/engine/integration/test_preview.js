import recordingPlan from '../../../docs/ruby_msa_recording_catalog.json' with { type: 'json' };
import { matchesContext } from '../voice/voice_policy.js';

export function makeTestPreview(decision) {
  if (decision.action === 'NO_ACTION' || decision.action === 'STOP_ACTIVITY') return null;
  const draft = recordingPlan.clips.find((clip) => clip.responseKey === decision.responseKey
    && clip.approvalStatus === 'NEEDS_RECORDING'
    && clip.permittedContexts.some((selector) => matchesContext(selector, decision))
    && !clip.forbiddenContexts.some((selector) => matchesContext(selector, decision))
    && (!clip.question || (clip.question.topic === decision.topic && clip.question.activityId === decision.activityId)));
  if (!draft) return null;
  const question = draft.question && Object.freeze({
    ...draft.question,
    options: Object.freeze(draft.question.options.map(({ optionId, aliases }) => Object.freeze({
      optionId, aliases: Object.freeze([...aliases]),
    }))),
  });
  return Object.freeze({
    label: 'TEST PREVIEW', presentationChannel: 'TEST_PREVIEW', clipId: draft.clipId, responseKey: draft.responseKey,
    text: draft.text, pendingQuestion: question ?? null,
  });
}
