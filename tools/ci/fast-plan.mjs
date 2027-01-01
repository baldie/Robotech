// What `npm run ci:fast` runs (#287), and how `--shard <n>/<count>` splits it
// (#3680). A shard runs its slice of the quick tests; the other checks run on
// shard 1 only, so none is paid for twice. Plain node, no shell.
import { spawnSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CACHE = 'node_modules/.cache';

/** `--shard 2/3` or `--shard=2/3` in `args`: `{ index, count }`, or null without the flag. Throws on a bad value. */
export function parseShard(args) {
	let value;
	for (let i = 0; i < args.length; i++) {
		if (args[i] === '--shard') {
			value = args[i + 1];
			if (value === undefined) throw new Error('--shard needs a value like 1/2');
		} else if (args[i].startsWith('--shard=')) value = args[i].slice('--shard='.length);
		else continue;
		break;
	}
	if (value === undefined) return null;
	const m = /^(\d+)\/(\d+)$/.exec(value);
	const index = m ? Number(m[1]) : 0;
	const count = m ? Number(m[2]) : 0;
	if (!m || index < 1 || count < 1 || index > count)
		throw new Error(`--shard ${value}: expected <n>/<count> with 1 <= n <= count, like 1/2`);
	return { index, count };
}

/**
 * Whether `args` holds `--no-tests` (#3805): typecheck, format and lint only.
 * Throws beside `--shard`, which picks a slice of the very tests it leaves out.
 * @param {string[]} args
 */
export function parseNoTests(args) {
	if (!args.includes('--no-tests')) return false;
	if (args.some((a) => a === '--shard' || a.startsWith('--shard=')))
		throw new Error('--no-tests does not go with --shard, which splits the tests');
	return true;
}

/**
 * Whether `args` holds `--changed` (#4310): of the quick tests, only those a
 * change can reach. Throws beside `--shard` (a slice of all the tests) and
 * `--no-tests` (none).
 * @param {string[]} args
 */
export function parseChanged(args) {
	if (!args.includes('--changed')) return false;
	if (args.some((a) => a === '--shard' || a.startsWith('--shard=')))
		throw new Error('--changed does not go with --shard, which splits all the tests');
	if (args.includes('--no-tests')) throw new Error('--changed does not go with --no-tests');
	return true;
}

/**
 * The files that differ from where this branch left `base`: committed, staged,
 * unstaged and untracked. Null when git cannot compare (no such ref, no common
 * commit in a shallow clone), and the caller then runs every test.
 * @param {string} base
 * @param {string} [root]
 * @returns {string[] | null}
 */
export function changedFiles(base, root = '.') {
	/** @param {string[]} args */
	const git = (...args) => {
		const run = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
		return run.status === 0 ? run.stdout : null;
	};
	const from = git('merge-base', base, 'HEAD')?.trim();
	if (!from) return null;
	// --no-renames names the old path too, --no-relative any path from the root.
	const edited = git('diff', '--name-only', '--no-renames', '--no-relative', '-z', from);
	const added = git('ls-files', '--others', '--exclude-standard', '-z');
	if (edited === null || added === null) return null;
	return [...new Set((edited + added).split('\0').filter(Boolean))];
}

/** How a test file reads the disk itself, which its imports do not show. */
const READS_DISK = /\b(?:readFile(?:Sync)?|readdir(?:Sync)?|globSync|ls-files)\b/;

/**
 * The quick tests that read files from disk (#4310). No import leads from what
 * they read to them, so `--changed` runs them every time. Searched for on each
 * run, so no list goes stale. One that reads through a helper is not found; the
 * PR's `ci` runs it.
 * @param {string} [root]
 * @returns {string[]}
 */
export function diskTests(root = '.') {
	return globSync('{src,tools}/**/*.test.ts', { cwd: root })
		.map((f) => f.replaceAll('\\', '/'))
		.filter((f) => !/\.(?:bake|sweep)\.test\.ts$/.test(f))
		.filter((f) => READS_DISK.test(readFileSync(join(root, f), 'utf8')))
		.sort();
}

/**
 * @param {{ shard?: { index: number, count: number } | null, tdd?: string[] | null, pullRequest?: boolean, tests?: boolean, related?: string[] | null }} [options]
 * @returns {string[][]}
 *
 * name, then the script and its arguments, run with this node.
 * `related` (`--changed`, #4310) is files: only the quick tests that are one of
 * them, or import one, run, each once however often it is reached.
 * `tests: false` leaves the quick tests out (`--no-tests`, #3805).
 * `tdd` is the arguments after `--tdd` (null: not asked for); `pullRequest` is a PR's CI run.
 */
export function planTasks({
	shard = null,
	tdd = null,
	pullRequest = false,
	tests = true,
	related = null
} = {}) {
	const first = !shard || shard.index === 1;
	const tasks = [];
	if (first) {
		tasks.push(
			[
				'typecheck (game)',
				'node_modules/typescript7/bin/tsc',
				'--noEmit',
				'--incremental',
				'--tsBuildInfoFile',
				`${CACHE}/tsc/game.tsbuildinfo`
			],
			[
				'typecheck (tools)',
				'node_modules/typescript7/bin/tsc',
				'--noEmit',
				'-p',
				'tsconfig.tools.json',
				'--incremental',
				'--tsBuildInfoFile',
				`${CACHE}/tsc/tools.tsbuildinfo`
			],
			['prettier', 'node_modules/prettier/bin/prettier.cjs', '--check', '--cache', '.'],
			[
				'eslint',
				'node_modules/eslint/bin/eslint.js',
				'--cache',
				'--cache-location',
				`${CACHE}/eslint/`,
				'.'
			]
		);
	}
	const quick = [
		// Starts with `tests`: tools/autonomy/ci-retry.ts reads a failed stage by that word.
		`tests${shard ? ` ${shard.index}/${shard.count}` : ''}${related ? ' a change can reach' : ''} (no bakes or sweeps)`,
		'tools/vitest.mjs',
		...(related ? ['related', '--run'] : ['run']),
		'--passWithNoTests',
		'--exclude',
		'**/*.bake.test.ts',
		'--exclude',
		'**/*.sweep.test.ts',
		...(shard ? ['--shard', `${shard.index}/${shard.count}`] : []),
		...(related ?? [])
	];
	if (tests) tasks.push(quick);
	// The TDD gate (#1557, tools/ci/tdd-gate.ts): only on a pull request in CI,
	// which hands it the PR's range and body, or locally with `--tdd` (the
	// arguments after it go to the gate). It fetches and makes worktrees, so the
	// edit loop never pays for it.
	if (first && (pullRequest || tdd)) {
		tasks.push(['tdd gate', '--no-warnings', 'tools/ci/tdd-gate.ts', ...(tdd ?? [])]);
	}
	return tasks;
}
