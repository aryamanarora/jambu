import { version } from '../../data-version.json';
import type { PackInfo } from './pack';

/** The version of the data that this site shows, as named in the menu. */
export const DB_VERSION = version;

declare const __JAMBU_PACK__: PackInfo | null;
/** Its packed files, from static/db/pack.json by way of vite.config.ts; null while developing. */
export const PACK = typeof __JAMBU_PACK__ === 'undefined' ? null : __JAMBU_PACK__;
