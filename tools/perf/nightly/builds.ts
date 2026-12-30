// The builds the nightly run times (#3865), in a worktree of its own beside the
// main checkout, as `npm run latest` keeps one: never David's checkout, never a
// builder's. Finished builds and the old build live in its `.nightly/`.
import { createHash } from 'node:crypto';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
	appendFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	truncateSync,
	writeFileSync
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { NIGHTLY_DIR } from '../../autonomy/worktree-sweep.ts';
import { npmSpawn } from '../../npm-spawn.ts';
import type { Merge } from './judge.ts';
import type { Built } from './night.ts';
import { SET_VERSION } from './scenes.ts';

const STATE = '.nightly';
/** Finished builds kept, newest first, besides the old one: enough for a hunt to go on the next night. */
const KEEP = 12;
/** What the game is built from: a merge that touches none of it cannot have slowed the game. */
export const GAME_PATHS = [
	'src',
	'public',
	'index.html',
	'vite.config.ts',
	'package.json',
	'package-lock.json'
];

const ENV = { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' };

function git(cwd: string, args: readonly string[]): string {
	const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: ENV, windowsHide: true });
	if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr || r.error?.message}`);
	return r.stdout.trim();
}

/** Where the worktree goes: beside the main checkout, whichever checkout asks. `worktrees:sweep` never removes it. */
export function nightlyDir(from: string): string {
	const first = /^worktree (.+)$/m.exec(git(from, ['worktree', 'list', '--porcelain']))?.[1];
	if (!first) throw new Error('git named no main checkout');
	return join(dirname(resolve(first)), NIGHTLY_DIR);
}

const MERGES = '%H%x09%P%x09%s%x09%b%x00';

/** `git log` in MERGES' form, newest first, as merges oldest first: `#3955 Earth: free 35 MB`. */
export function parseMerges(log: string): Merge[] {
	return log
		.split('\0')
		.map((entry) => entry.trim())
		.filter(Boolean)
		.map((entry) => {
			const [sha = '', parents = '', subject = '', body = ''] = entry.split('\t');
			const pr = /^Merge pull request (#\d+)/.exec(subject)?.[1];
			const about = body.trim().split('\n')[0]!.trim();
			return {
				sha,
				parent: parents.split(' ')[0]!,
				title: pr && about ? `${pr} ${about}` : subject
			};
		})
		.reverse();
}

export interface Builds {
	readonly state: string;
	log(line: string): void;
	head(): Promise<string>;
	build(sha: string): Promise<Built>;
	old(): { sha: string; dir: string } | null;
	keepOld(sha: string, dir: string): { sha: string; dir: string };
	merges(good: string, bad: string): Merge[];
	/** Stops a build under way, and only that. */
	kill(): void;
}

export function openBuilds(from: string, dir = nightlyDir(from)): Builds {
	const state = join(dir, STATE);
	const builds = join(state, 'builds');
	const logFile = join(state, 'nightly.log');
	const oldFile = join(state, 'old.json');
	let running: ChildProcess | null = null;

	const ready = () => {
		if (!existsSync(dir)) {
			git(from, ['fetch', '--quiet', 'origin', 'main']);
			git(from, ['worktree', 'add', '--detach', dir, 'origin/main']);
		} else if (!existsSync(join(dir, '.git')))
			throw new Error(`${dir} is not a git worktree: move it aside`);
		mkdirSync(builds, { recursive: true });
	};
	const write = (text: string) => {
		if (!existsSync(state)) return;
		if (existsSync(logFile) && statSync(logFile).size > 5_000_000) truncateSync(logFile, 0);
		appendFileSync(logFile, text);
	};
	const npm = (args: readonly string[]): Promise<string | null> =>
		new Promise((done) => {
			const n = npmSpawn('npm', args);
			const child = spawn(
				n.shell ? [n.command, ...n.args].join(' ') : n.command,
				n.shell ? [] : n.args,
				{
					cwd: dir,
					env: ENV,
					shell: n.shell,
					windowsHide: true,
					stdio: ['ignore', 'pipe', 'pipe']
				}
			);
			running = child;
			let tail = '';
			const take = (b: Buffer) => {
				write(b.toString());
				tail = (tail + b.toString()).slice(-2000);
			};
			child.stdout.on('data', take);
			child.stderr.on('data', take);
			child.on('error', (e) => done(e.message));
			child.on('close', (code) => {
				running = null;
				done(code === 0 ? null : (tail.trim().split('\n').at(-1) ?? `exit ${code}`).trim());
			});
		});

	return {
		state,
		log: (line) => write(`[${new Date().toISOString()}] ${line}\n`),
		head: async () => {
			ready();
			git(dir, ['fetch', '--quiet', 'origin', 'main']);
			return git(dir, ['rev-parse', 'origin/main']);
		},
		build: async (sha) => {
			ready();
			const out = join(builds, sha);
			if (existsSync(join(out, 'index.html'))) return { dir: out };
			git(dir, ['checkout', '--quiet', '--force', '--detach', sha]);
			const lock = createHash('sha256')
				.update(readFileSync(join(dir, 'package-lock.json')))
				.digest('hex');
			const lockFile = join(state, 'installed-lock');
			const installed = existsSync(lockFile) ? readFileSync(lockFile, 'utf8') : '';
			if (installed !== lock || !existsSync(join(dir, 'node_modules'))) {
				rmSync(lockFile, { force: true });
				const failed = await npm(['ci', '--no-audit', '--no-fund']);
				if (failed) return { failed: `npm ci: ${failed}` };
				writeFileSync(lockFile, lock);
			}
			// Built aside and moved in whole, so a build stopped half way is never taken for one.
			const half = join(state, 'building');
			rmSync(half, { recursive: true, force: true });
			const failed = await npm(['run', 'build', '--', '--outDir', half, '--emptyOutDir']);
			if (failed) return { failed };
			if (!existsSync(join(half, 'index.html'))) return { failed: 'no index.html' };
			cpSync(half, out, { recursive: true });
			rmSync(half, { recursive: true, force: true });
			const byAge = readdirSync(builds)
				.map((name) => ({ path: join(builds, name), at: statSync(join(builds, name)).mtimeMs }))
				.sort((a, b) => b.at - a.at);
			for (const { path } of byAge.slice(KEEP)) rmSync(path, { recursive: true, force: true });
			return { dir: out };
		},
		old: () => {
			if (!existsSync(oldFile)) return null;
			const kept = JSON.parse(readFileSync(oldFile, 'utf8')) as { set: number; sha: string };
			const at = join(state, 'old', kept.sha);
			// Another set of scenes: this build may not know their words.
			if (kept.set !== SET_VERSION || !existsSync(join(at, 'index.html'))) return null;
			return { sha: kept.sha, dir: at };
		},
		keepOld: (sha, from) => {
			mkdirSync(state, { recursive: true });
			const all = join(state, 'old');
			rmSync(all, { recursive: true, force: true });
			const at = join(all, sha);
			cpSync(from, at, { recursive: true });
			writeFileSync(oldFile, JSON.stringify({ set: SET_VERSION, sha }));
			return { sha, dir: at };
		},
		merges: (good, bad) =>
			parseMerges(
				git(dir, [
					'log',
					'--first-parent',
					`--format=${MERGES}`,
					`${good}..${bad}`,
					'--',
					...GAME_PATHS
				])
			),
		kill: () => {
			// npm runs through a shell on Windows: its children go with it.
			if (running?.pid && process.platform === 'win32')
				spawnSync('taskkill', ['/PID', String(running.pid), '/T', '/F'], { windowsHide: true });
			else running?.kill();
		}
	};
}
