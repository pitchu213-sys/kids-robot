export const DEFAULT_POLICY = Object.freeze({
  maxRecentMessages: 6,
  maxStoredCodePoints: 256,
  questionTimeoutMs: 120_000,
  inactivityTimeoutMs: 300_000,
  maxActivityHistory: 16,
  maxPromptsPerSession: 256,
});

export function createPolicy(overrides = {}) {
  const policy = { ...DEFAULT_POLICY };
  for (const [key, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(DEFAULT_POLICY, key) || !Number.isSafeInteger(value) || value < 1) {
      throw new RangeError(`Invalid context policy value for ${key}`);
    }
    policy[key] = value;
  }
  return Object.freeze(policy);
}

export function validateTime(now, previous = 0) {
  if (!Number.isSafeInteger(now) || now < previous) {
    throw new RangeError('Host time must be a nondecreasing integer in milliseconds');
  }
}

export function requireString(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${field} must be a nonempty string`);
  return value;
}

export function limitMessage(text, limit) {
  let stored = '';
  let length = 0;
  for (const point of text) {
    if (length === limit) break;
    stored += point;
    length++;
  }
  return stored;
}
