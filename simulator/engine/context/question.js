import { requireString, validateTime } from './policy.js';

export function createQuestion(prompt, now, policy, adapter) {
  const { presented, type, questionId, topic, purpose, activityId = null } = prompt;
  if (presented !== true) throw new TypeError('Question presentation must be confirmed by the host');
  if (!['YES_NO', 'CHOICE', 'OPEN'].includes(type)) throw new TypeError('Invalid question type');
  requireString(questionId, 'questionId');
  requireString(topic, 'topic');
  requireString(purpose, 'purpose');
  if (activityId !== null) requireString(activityId, 'activityId');
  if (purpose === 'ACTIVITY_PROPOSAL' && (type !== 'YES_NO' || topic === 'UNKNOWN')) {
    throw new TypeError('An activity proposal needs a YES_NO question and a known topic');
  }

  const options = prompt.options ?? [];
  if (!Array.isArray(options) || (type === 'CHOICE' ? options.length < 2 : options.length !== 0)) {
    throw new TypeError('Only CHOICE questions take options, with at least two');
  }
  const ids = new Set();
  const copiedOptions = options.map(({ optionId, aliases }) => {
    requireString(optionId, 'optionId');
    if (ids.has(optionId)) throw new TypeError('Duplicate option ID');
    ids.add(optionId);
    if (!Array.isArray(aliases) || aliases.length === 0) throw new TypeError('Option aliases are required');
    return Object.freeze({
      optionId,
      aliases: Object.freeze(aliases.map((alias) => {
        requireString(alias, 'alias');
        if (!adapter.normalizeText(alias)) throw new TypeError('An option alias normalizes to empty text');
        return alias;
      })),
    });
  });

  const maximumExpiry = now + policy.questionTimeoutMs;
  const expiresAt = prompt.expiresAt ?? maximumExpiry;
  validateTime(expiresAt, now);
  if (expiresAt === now || expiresAt > maximumExpiry) throw new RangeError('Question expiry is outside the allowed window');
  return Object.freeze({
    questionId, type, topic, purpose, activityId, options: Object.freeze(copiedOptions), createdAt: now, expiresAt,
  });
}
