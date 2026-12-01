import { PRESENTATION_HINTS, RESPONSE_CATALOG, RESPONSE_KEYS, SAFETY_STATUSES, TOPICS } from './response_catalog.js';
import { APPROVAL_STATUSES, CLIP_ROLES, isId, isList, isLocalAudioPath, isObject, isSafetyAction, isText } from './voice_policy.js';

export const VOICE_SCHEMA_VERSION = 1;
const packStatuses = ['RECORDING_PLAN', 'PRODUCTION', 'TEST_ONLY'];
const allowedSelectorKeys = new Set(['action', 'topic', 'activityId', 'safetyStatus', 'presentationHint', 'reasonCode']);

function validSelector(selector) {
  return isObject(selector) && Object.keys(selector).length > 0
    && Object.entries(selector).every(([key, value]) => allowedSelectorKeys.has(key) && ({
      action: () => typeof value === 'string' && Object.hasOwn(RESPONSE_CATALOG, value),
      topic: () => TOPICS.includes(value),
      activityId: () => value === null || isText(value),
      safetyStatus: () => SAFETY_STATUSES.includes(value),
      presentationHint: () => PRESENTATION_HINTS.includes(value),
      reasonCode: () => isText(value),
    })[key]());
}

function copyQuestion(question) {
  if (question === undefined || question === null) return null;
  if (!isObject(question) || !['YES_NO', 'CHOICE', 'OPEN'].includes(question.type)
      || !TOPICS.includes(question.topic) || !isText(question.purpose)
      || !(question.activityId === null || isText(question.activityId))
      || !isList(question.options, (option) => isObject(option) && isId(option.optionId)
        && isList(option.aliases, isText) && option.aliases.length > 0)
      || (question.type === 'CHOICE' ? question.options.length < 2 : question.options.length !== 0)
      || new Set(question.options.map(({ optionId }) => optionId)).size !== question.options.length) {
    throw new TypeError('Invalid spoken question metadata');
  }
  if (question.purpose === 'ACTIVITY_PROPOSAL' && (question.type !== 'YES_NO' || !question.activityId || question.topic === 'UNKNOWN')) {
    throw new TypeError('An activity proposal requires a named activity and a yes/no question');
  }
  return Object.freeze({
    type: question.type, topic: question.topic, purpose: question.purpose, activityId: question.activityId,
    options: Object.freeze(question.options.map(({ optionId, aliases }) => Object.freeze({ optionId, aliases: Object.freeze([...aliases]) }))),
  });
}

function copyAsset(asset) {
  if (!isObject(asset) || !isId(asset.clipId) || !isText(asset.text) || !isLocalAudioPath(asset.localAudioPath)
      || !CLIP_ROLES.includes(asset.role) || !isList(asset.responseKeys, (key) => RESPONSE_KEYS.includes(key))
      || asset.responseKeys.length === 0 || new Set(asset.responseKeys).size !== asset.responseKeys.length
      || !isList(asset.permittedContexts, validSelector) || asset.permittedContexts.length === 0
      || !isList(asset.forbiddenContexts, validSelector) || !PRESENTATION_HINTS.includes(asset.presentationHint)
      || !APPROVAL_STATUSES.includes(asset.approvalStatus)
      || (asset.durationMs !== undefined && (!Number.isSafeInteger(asset.durationMs) || asset.durationMs <= 0))) {
    throw new TypeError('Invalid audio asset schema or local path');
  }
  const question = copyQuestion(asset.question);
  const questionsInText = asset.text.match(/[?؟]/gu)?.length ?? 0;
  if (questionsInText !== (question ? 1 : 0)) throw new TypeError('Transcript and spoken question metadata disagree');
  const { clipId, text, localAudioPath, role, responseKeys, permittedContexts, forbiddenContexts, presentationHint, approvalStatus, durationMs } = asset;
  return Object.freeze({
    clipId, text, localAudioPath, role, responseKeys: Object.freeze([...responseKeys]),
    permittedContexts: Object.freeze(permittedContexts.map((context) => Object.freeze({ ...context }))),
    forbiddenContexts: Object.freeze(forbiddenContexts.map((context) => Object.freeze({ ...context }))),
    presentationHint, approvalStatus, ...(durationMs === undefined ? {} : { durationMs }), question,
  });
}

function copyVariant(variant, byId) {
  if (!isObject(variant) || !isId(variant.variantId) || typeof variant.action !== 'string' || !Object.hasOwn(RESPONSE_CATALOG, variant.action)
      || variant.action === 'NO_ACTION' || variant.responseKey !== RESPONSE_CATALOG[variant.action].responseKey
      || variant.purpose !== RESPONSE_CATALOG[variant.action].purpose || !['COMPLETE', 'MODULAR'].includes(variant.kind)
      || !APPROVAL_STATUSES.includes(variant.approvalStatus) || !isList(variant.clipIds, (id) => byId.has(id))
      || !variant.clipIds.length || new Set(variant.clipIds).size !== variant.clipIds.length) {
    throw new TypeError('Invalid approved response variant');
  }
  const clips = variant.clipIds.map((id) => byId.get(id));
  if (clips.some((clip) => !clip.responseKeys.includes(variant.responseKey))) {
    throw new TypeError('Variant audio is incompatible with the response key');
  }
  const roles = clips.map(({ role }) => role).join(',');
  const safety = isSafetyAction(variant.action);
  const singleRole = safety ? 'SAFETY' : variant.action === 'CLARIFY' ? 'CLARIFICATION' : 'COMPLETE_RESPONSE';
  if ((variant.kind === 'COMPLETE' && roles !== singleRole)
      || (variant.kind === 'MODULAR' && (safety || ['STOP_ACTIVITY', 'CLARIFY'].includes(variant.action)
        || !['REACTION,RESPONSE', 'RESPONSE,FOLLOW_UP', 'REACTION,RESPONSE,FOLLOW_UP'].includes(roles)))) {
    throw new TypeError('Invalid complete or modular clip roles');
  }
  const last = clips.at(-1);
  if (clips.slice(0, -1).some(({ question }) => question !== null)
      || (last.question && !['PROPOSE_ACTIVITY', 'CLARIFY'].includes(variant.action))
      || (variant.action === 'CLARIFY' && last.question?.purpose === 'ACTIVITY_PROPOSAL')
      || (variant.action === 'PROPOSE_ACTIVITY' && last.question?.purpose !== 'ACTIVITY_PROPOSAL')) {
    throw new TypeError('Question placement or purpose is incompatible with the response');
  }
  if (last.question?.activityId && !last.permittedContexts.some((context) => context.action === variant.action
      && context.topic === last.question.topic && context.activityId === last.question.activityId)) {
    throw new TypeError('Activity-specific audio must declare its exact permitted context');
  }
  const { variantId, action, responseKey, purpose, kind, approvalStatus, clipIds } = variant;
  return Object.freeze({ variantId, action, responseKey, purpose, kind, approvalStatus, clipIds: Object.freeze([...clipIds]) });
}

export function validateVoicePack(pack) {
  if (!isObject(pack) || pack.schemaVersion !== VOICE_SCHEMA_VERSION) throw new TypeError('Incompatible voice pack schema version');
  if (!isId(pack.id) || !isId(pack.voiceIdentity) || !isText(pack.outputLocale)
      || typeof pack.version !== 'string' || !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u.test(pack.version)
      || !packStatuses.includes(pack.implementationStatus) || !Array.isArray(pack.assets) || !Array.isArray(pack.variants)) {
    throw new TypeError('Invalid voice pack manifest');
  }
  let locale;
  try {
    [locale] = Intl.getCanonicalLocales(pack.outputLocale);
  } catch {
    throw new TypeError('Invalid output locale');
  }
  const assets = Array.from(pack.assets, copyAsset);
  const byId = new Map(assets.map((asset) => [asset.clipId, asset]));
  if (byId.size !== assets.length || new Set(assets.map(({ localAudioPath }) => localAudioPath)).size !== assets.length) {
    throw new TypeError('Duplicate audio clip ID or local path');
  }
  const variants = Array.from(pack.variants, (variant) => copyVariant(variant, byId));
  if (new Set(variants.map(({ variantId }) => variantId)).size !== variants.length) throw new TypeError('Duplicate response variant ID');
  if (new Set(variants.map(({ responseKey, clipIds }) => JSON.stringify([responseKey, ...clipIds]))).size !== variants.length) {
    throw new TypeError('Duplicate response audio sequence');
  }
  if (pack.implementationStatus === 'RECORDING_PLAN' && [...assets, ...variants].some(({ approvalStatus }) => approvalStatus === 'APPROVED')) {
    throw new TypeError('Recording plans cannot declare approved audio');
  }
  return Object.freeze({
    id: pack.id, outputLocale: locale, voiceIdentity: pack.voiceIdentity, version: pack.version,
    schemaVersion: pack.schemaVersion, implementationStatus: pack.implementationStatus,
    assets: Object.freeze(assets), variants: Object.freeze(variants), assetsById: Object.freeze(Object.fromEntries(byId)),
  });
}
