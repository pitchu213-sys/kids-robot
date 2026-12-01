import { validateVoicePack } from './voice_manifest.js';

export const DEFAULT_VOICE_PACK_ID = 'ruby.msa';
export const msaVoicePack = validateVoicePack({
  id: DEFAULT_VOICE_PACK_ID,
  outputLocale: 'ar',
  voiceIdentity: 'ruby-msa-v1',
  version: '1.0.0',
  schemaVersion: 1,
  implementationStatus: 'RECORDING_PLAN',
  assets: [],
  variants: [],
});

export class VoiceRegistry {
  #byId = new Map();
  #identities = new Set();
  #allowTestPacks;
  #defaultPackId;

  constructor({ allowTestPacks = false, defaultPack = msaVoicePack } = {}) {
    if (typeof allowTestPacks !== 'boolean') throw new TypeError('allowTestPacks must be a boolean');
    this.#allowTestPacks = allowTestPacks;
    this.#defaultPackId = this.register(defaultPack).id;
  }

  register(pack) {
    const validated = validateVoicePack(pack);
    if (validated.implementationStatus === 'TEST_ONLY' && !this.#allowTestPacks) {
      throw new TypeError('Test-only voice packs require a test registry');
    }
    const identity = `${validated.outputLocale}/${validated.voiceIdentity}`;
    if (this.#byId.has(validated.id) || this.#identities.has(identity)) throw new TypeError('Duplicate voice pack or output voice identity');
    this.#byId.set(validated.id, validated);
    this.#identities.add(identity);
    return validated;
  }

  select(packId = this.#defaultPackId) {
    const pack = this.#byId.get(packId);
    if (!pack) throw new RangeError('Voice pack is not registered');
    return pack;
  }

  list() {
    return Object.freeze([...this.#byId.values()]);
  }
}

export function createVoiceRegistry(options) {
  return new VoiceRegistry(options);
}
