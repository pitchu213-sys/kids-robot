export const PACK_SCHEMA_VERSION = 1;
const capabilityNames = Object.freeze(['textUnderstanding', 'asr', 'localAI', 'voice']);
const capabilityStatuses = new Set(['IMPLEMENTED', 'PLANNED', 'UNSUPPORTED']);
const packStatuses = new Set(['PRODUCTION', 'EXPERIMENTAL', 'TEST_ONLY']);
const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u;

export function normalizeLocale(locale) {
  if (typeof locale !== 'string' || !locale) throw new TypeError('Pack locale must be a nonempty locale tag');
  try {
    return Intl.getCanonicalLocales(locale)[0];
  } catch {
    throw new RangeError(`Invalid locale tag: ${locale}`);
  }
}

export function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') throw new TypeError('A language pack manifest is required');
  const { id, locale, version, schemaVersion, displayName, capabilities, implementationStatus } = manifest;
  if (schemaVersion !== PACK_SCHEMA_VERSION) throw new RangeError(`Incompatible language pack schema version: ${schemaVersion}`);
  if (typeof id !== 'string' || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/u.test(id)) throw new TypeError('Invalid language pack ID');
  const canonicalLocale = normalizeLocale(locale);
  if (typeof version !== 'string' || !versionPattern.test(version)) throw new TypeError('Pack version must be MAJOR.MINOR.PATCH');
  if (typeof displayName !== 'string' || !displayName.trim()) throw new TypeError('Pack displayName is required');
  if (!packStatuses.has(implementationStatus)) throw new TypeError('Invalid pack implementationStatus');
  if (!capabilities || Object.keys(capabilities).length !== capabilityNames.length
      || capabilityNames.some((name) => !Object.hasOwn(capabilities, name) || !capabilityStatuses.has(capabilities[name]))) {
    throw new TypeError('Invalid language pack capabilities');
  }
  if (capabilities.textUnderstanding !== 'IMPLEMENTED') throw new TypeError('A registered pack requires implemented text understanding');
  if (capabilities.asr === 'IMPLEMENTED' || capabilities.localAI === 'IMPLEMENTED' || capabilities.voice === 'IMPLEMENTED') {
    throw new TypeError('Schema 1 only exposes text capabilities');
  }
  return Object.freeze({
    id, locale: canonicalLocale, version, schemaVersion, displayName,
    capabilities: Object.freeze({ ...capabilities }), implementationStatus,
  });
}
