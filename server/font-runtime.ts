// Keep native font I/O outside Vite's bundled config, like media-tools.ts.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export const fontRegistry=require('../shared/fonts/registry.cjs') as typeof import('../shared/fonts/registry.cjs');
export const fontAssets=require('../shared/fonts/assets.cjs') as typeof import('../shared/fonts/assets.cjs');
export const fontTransport=require('../shared/fonts/transport.cjs') as typeof import('../shared/fonts/transport.cjs');
