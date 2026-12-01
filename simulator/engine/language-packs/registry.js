import { tunisianPack } from './ar-TN/index.js';
import { validateAdapter } from './contract.js';
import { normalizeLocale, validateManifest } from './manifest.js';

export const DEFAULT_LOCALE = tunisianPack.manifest.locale;

export class LanguagePackRegistry {
  #byLocale = new Map();
  #ids = new Set();
  #adapters = new Set();

  constructor() {
    this.register(tunisianPack);
  }

  register(pack) {
    const manifest = validateManifest(pack?.manifest);
    const adapter = validateAdapter(pack?.adapter);
    if (this.#ids.has(manifest.id)) throw new Error(`Duplicate language pack ID: ${manifest.id}`);
    if (this.#byLocale.has(manifest.locale)) throw new Error(`Duplicate language pack locale: ${manifest.locale}`);
    if (this.#adapters.has(adapter)) throw new Error('Adapter already belongs to a registered language pack');
    const registered = Object.freeze({ manifest, adapter });
    this.#byLocale.set(manifest.locale, registered);
    this.#ids.add(manifest.id);
    this.#adapters.add(adapter);
    return registered;
  }

  select(locale = DEFAULT_LOCALE, adapter) {
    const canonicalLocale = normalizeLocale(locale);
    const pack = this.#byLocale.get(canonicalLocale);
    if (!pack) throw new RangeError(`Unsupported language pack locale: ${canonicalLocale}`);
    if (adapter !== undefined && pack.adapter !== adapter) {
      throw new TypeError(`Adapter does not belong to the registered pack for ${canonicalLocale}`);
    }
    return pack;
  }

  list() {
    return Object.freeze([...this.#byLocale.values()].map(({ manifest }) => manifest));
  }
}

export function createLanguagePackRegistry() {
  return new LanguagePackRegistry();
}
