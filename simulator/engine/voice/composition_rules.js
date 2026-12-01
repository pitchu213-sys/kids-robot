import { isSafetyAction, matchesContext } from './voice_policy.js';

function permitsClip(clip, decision, available) {
  const safety = isSafetyAction(decision.action);
  return clip.approvalStatus === 'APPROVED' && available.has(clip.localAudioPath)
    && clip.permittedContexts.some((context) => matchesContext(context, decision)
      && (!safety || (context.action === decision.action && context.safetyStatus === decision.safetyStatus)))
    && !clip.forbiddenContexts.some((context) => matchesContext(context, decision));
}

export function findComposition(pack, decision, available, history, policy) {
  const variants = pack.variants.filter(({ responseKey, approvalStatus }) => responseKey === decision.responseKey && approvalStatus === 'APPROVED');
  if (!variants.length) return { reason: 'NO_APPROVED_VARIANT' };
  const candidates = [];
  for (const variant of variants) {
    if (variant.clipIds.length > policy.maxClips) continue;
    const clips = variant.clipIds.map((id) => pack.assetsById[id]);
    if (!clips.every((clip) => permitsClip(clip, decision, available))) continue;
    const question = clips.at(-1).question;
    if (question && (question.topic !== decision.topic || question.activityId !== decision.activityId)) continue;
    candidates.push({ variant, clips, question });
  }
  if (!candidates.length) return { reason: 'NO_AVAILABLE_COMPATIBLE_AUDIO' };
  if (isSafetyAction(decision.action) || decision.action === 'STOP_ACTIVITY') return { selected: candidates[0] };

  // Within the eligible set avoid the immediately preceding variant, then favor complete audio.
  const alternatives = candidates.filter(({ variant }) => variant.variantId !== history.at(-1));
  const pool = alternatives.length ? alternatives : candidates;
  const complete = pool.filter(({ variant }) => variant.kind === 'COMPLETE');
  const preferred = complete.length ? complete : pool;
  const selected = preferred.reduce((best, candidate) =>
    history.lastIndexOf(candidate.variant.variantId) < history.lastIndexOf(best.variant.variantId) ? candidate : best);
  return { selected };
}
