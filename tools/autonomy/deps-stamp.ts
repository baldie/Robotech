// Installs the deps only when package-lock.json changed since the last
// install (#1415). The merge sweep's refresh runs ci:fast on several PR
// branches in one checkout; a PR that changed the lockfile needs `npm ci`
// before its ci:fast, the rest reuse what is installed.
//
// Plain Node (node: only), so the sweep can import it before any install.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const STAMP = join('node_modules', '.deps-stamp');

/** The lockfile's hash, or '' when there is none. */
export function lockHash(cwd = '.'): string {
	const lock = join(cwd, 'package-lock.json');
	if (!existsSync(lock)) return '';
	return createHash('sha256').update(readFileSync(lock)).digest('hex');
}

/** Whether the installed deps were installed from this lockfile. */
export function depsCurrent(cwd = '.'): boolean {
	const stamp = join(cwd, STAMP);
	return existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === lockHash(cwd);
}

/**
 * Runs `npm ci` unless the deps match the lockfile, then stamps them.
 * `run` spawns a command and returns its exit status.
 */
export function ensureDeps(run: (cmd: 'npm', args: string[]) => number, cwd = '.'): boolean {
	if (depsCurrent(cwd)) return false;
	const status = run('npm', ['ci', '--no-audit', '--no-fund']);
	if (status !== 0) throw new Error(`npm ci failed (exit ${status})`);
	const stamp = join(cwd, STAMP);
	mkdirSync(dirname(stamp), { recursive: true });
	writeFileSync(stamp, `${lockHash(cwd)}\n`);
	return true;
}
