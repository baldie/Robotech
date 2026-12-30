// Where the nights are kept (#3865): `nightly/pc.jsonl` on `mach-data`, Mach's
// own branch, one line a night. Read with git; written through GitHub's API as
// the Robotech Runner app, whose key is already on David's PC.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { APP, mintInstallationToken } from '../../autonomy/app-token.ts';
import type { Night } from './judge.ts';

export const BRANCH = 'mach-data';
export const NIGHTS_PATH = 'nightly/pc.jsonl';

/** Oldest first. A line that cannot be read is an error, never a night dropped. */
export function parseNights(text: string): Night[] {
	return text
		.split('\n')
		.filter((l) => l.trim())
		.map((l) => JSON.parse(l) as Night);
}

/** `text` with `nights` in it, each in place of any line of its date, in date order. */
export function withNights(text: string, nights: readonly Night[]): string {
	const by = new Map(parseNights(text).map((n) => [n.date, n]));
	for (const n of nights) by.set(n.date, n);
	return [...by.values()]
		.sort((a, b) => (a.date < b.date ? -1 : 1))
		.map((n) => `${JSON.stringify(n)}\n`)
		.join('');
}

export interface Store {
	read(): Promise<Night[]>;
	save(nights: readonly Night[]): Promise<void>;
}

/** A file on this machine: a run by hand, which never writes to `mach-data`. */
export function fileStore(file: string): Store {
	const text = () => (existsSync(file) ? readFileSync(file, 'utf8') : '');
	return {
		read: async () => parseNights(text()),
		save: async (nights) => {
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, withNights(text(), nights));
		}
	};
}

/** Its own ref: the sweep fetches in the same checkout at 4:00 too, and would move FETCH_HEAD. */
const REF = 'refs/perf/nights';

/** The nights on the branch now: git alone, so it works in a cloud session too. */
export function readBranch(branch = BRANCH, cwd: string = import.meta.dirname): Night[] {
	const git = (...args: string[]) => {
		const r = spawnSync('git', args, {
			encoding: 'utf8',
			cwd,
			windowsHide: true,
			maxBuffer: 1 << 28
		});
		if (r.status !== 0)
			throw new Error(`could not read the nights on ${branch}: ${r.stderr || r.error?.message}`);
		return r.stdout;
	};
	git('fetch', '--quiet', 'origin', `+refs/heads/${branch}:${REF}`);
	// From the top of the tree: git reads a path as beside the folder it runs in.
	const listed = git('ls-tree', '--full-tree', '--name-only', REF, NIGHTS_PATH);
	// No file yet: the first night starts it.
	return listed.trim() ? parseNights(git('show', `${REF}:${NIGHTS_PATH}`)) : [];
}

export function branchStore(branch = BRANCH): Store {
	const url = `https://api.github.com/repos/${APP.repo}/contents/${NIGHTS_PATH}`;
	const call = async (path: string, init: { method?: string; body?: string; accept?: string }) => {
		const { token } = await mintInstallationToken();
		return fetch(path, {
			method: init.method ?? 'GET',
			...(init.body ? { body: init.body } : {}),
			headers: {
				Accept: init.accept ?? 'application/vnd.github+json',
				Authorization: `token ${token}`,
				'User-Agent': 'robotech-runner'
			}
		});
	};
	const need = async (res: Response) => {
		if (!res.ok) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 300)}`);
		return res;
	};
	return {
		read: async () => readBranch(branch),
		save: async (nights) => {
			for (let attempt = 1; ; attempt++) {
				const at = await call(`${url}?ref=${branch}`, {
					accept: 'application/vnd.github.object+json'
				});
				const sha =
					at.status === 404 ? undefined : ((await (await need(at)).json()) as { sha: string }).sha;
				const text = sha
					? await (
							await need(
								await call(`${url}?ref=${branch}`, { accept: 'application/vnd.github.raw+json' })
							)
						).text()
					: '';
				const res = await call(url, {
					method: 'PUT',
					body: JSON.stringify({
						message: `nightly: ${nights.map((n) => `${n.date} ${n.state}`).join(', ')} (#3865)`,
						branch,
						content: Buffer.from(withNights(text, nights)).toString('base64'),
						...(sha ? { sha } : {})
					})
				});
				if (res.ok) return;
				// 409: Mach pushed between the read and the write. Read again.
				if (res.status !== 409 || attempt >= 4) await need(res);
			}
		}
	};
}
