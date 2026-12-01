import { findComposition } from './composition_rules.js';
import { createVoiceRegistry, VoiceRegistry } from './voice_registry.js';
import { isId, isList, isLocalAudioPath, isSafetyAction, normalizeVoicePolicy, permitsDecision, validDecision } from './voice_policy.js';

const defaultRegistry = createVoiceRegistry();

function silent(status, responseKey, voicePackId, reason) {
  return {
    status, responseKey, voicePackId, variantId: null, approvedClipIds: [], playbackSequence: [],
    presentationHints: [], pendingQuestion: null, reasonCodes: [reason],
  };
}

export function composeVoice(input) {
  const { decision, voicePackId, registry = defaultRegistry } = input ?? {};
  if (!validDecision(decision)) return silent('UNAVAILABLE', null, null, 'INVALID_DECISION');
  const { action, responseKey } = decision;
  if (action === 'NO_ACTION') return silent('SILENT', responseKey, null, 'INTENTIONAL_SILENCE');
  const stop = action === 'STOP_ACTIVITY';
  const safety = isSafetyAction(action);
  const silentStatus = stop || safety ? 'SILENT' : 'UNAVAILABLE';
  if (!permitsDecision(decision)) return silent('SILENT', responseKey, null, 'SAFETY_SILENCE');
  if (!(registry instanceof VoiceRegistry) || (voicePackId !== undefined && !isId(voicePackId))) {
    return silent(silentStatus, responseKey, null, 'INVALID_VOICE_SELECTION');
  }
  let pack;
  try {
    pack = registry.select(voicePackId);
  } catch {
    return silent(silentStatus, responseKey, null, 'VOICE_PACK_UNAVAILABLE');
  }
  const policy = normalizeVoicePolicy(input.policy);
  const available = input.availableAudioPaths ?? [];
  if (!policy || !isList(available, isLocalAudioPath)) {
    return silent(silentStatus, responseKey, pack.id, 'INVALID_AUDIO_AVAILABILITY_OR_POLICY');
  }
  let history = [];
  if (!stop && !safety && policy.recentHistoryLimit > 0) {
    const recent = input.recentVariantIds ?? [];
    if (!Array.isArray(recent)) return silent('UNAVAILABLE', responseKey, pack.id, 'INVALID_RECENT_HISTORY');
    history = recent.slice(-policy.recentHistoryLimit);
    if (!isList(history, isId)) return silent('UNAVAILABLE', responseKey, pack.id, 'INVALID_RECENT_HISTORY');
  }

  const { selected, reason } = findComposition(pack, decision, new Set(available), history, policy);
  if (!selected) return silent(silentStatus, responseKey, pack.id, reason);
  const { variant, clips, question } = selected;
  return {
    status: 'SPEAK', responseKey, voicePackId: pack.id, variantId: variant.variantId,
    approvedClipIds: clips.map(({ clipId }) => clipId),
    playbackSequence: clips.map(({ clipId, localAudioPath, durationMs }) => ({
      clipId, localAudioPath, ...(durationMs === undefined ? {} : { durationMs }),
    })),
    presentationHints: clips.map(({ presentationHint }) => presentationHint),
    pendingQuestion: question,
    reasonCodes: [variant.kind === 'COMPLETE' ? 'APPROVED_COMPLETE_RESPONSE' : 'APPROVED_MODULAR_SEQUENCE'],
  };
}
