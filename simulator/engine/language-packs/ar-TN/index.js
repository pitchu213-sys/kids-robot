import manifest from './manifest.json' with { type: 'json' };
import { validateManifest } from '../manifest.js';
import { tunisianAdapter } from './adapter.js';

export { tunisianAdapter };
export const tunisianPack = Object.freeze({ manifest: validateManifest(manifest), adapter: tunisianAdapter });
