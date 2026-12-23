// What kit.test.ts and kit.sweep.test.ts share (#2713).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KITS_DIR, KITS_MANIFEST, type KitEntry } from './kit';
import { EH98_ROOT } from './eh98';
import { SEALED_DIR } from './sealed';

export const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
export const OUT = join(REPO_ROOT, 'public/assets', KITS_DIR);
export const committed = JSON.parse(readFileSync(join(OUT, KITS_MANIFEST), 'utf8')) as KitEntry[];
export const SEALED_OUT = join(REPO_ROOT, 'public/assets', SEALED_DIR);
/** Whether a kit is cut from EH98's bundle (#1043). */
export const eh98 = (source: string) => source.startsWith(EH98_ROOT);
