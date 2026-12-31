import type { PackInfo } from './pack';

/** The data release this site is built for, as shown in the menu (scripts/db-release.json). */
export const DB_VERSION = '40';

declare const __JAMBU_PACK__: PackInfo | null;
/** Its packed files, from static/db/pack.json by way of vite.config.ts; null while developing. */
export const PACK = typeof __JAMBU_PACK__ === 'undefined' ? null : __JAMBU_PACK__;
