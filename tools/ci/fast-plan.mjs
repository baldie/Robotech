// What `npm run ci:fast` runs (#287), and how `--shard <n>/<count>` splits it
// (#3680). A shard runs its slice of the quick tests; the other checks run on
// shard 1 only, so none is paid for twice. Plain node, no shell.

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
 * Whether `args` holds `--changed` (#4041): only the quick tests whose imports
 * reach a file changed since origin/main. Throws beside `--shard` (a slice of
 * all the tests) and `--no-tests` (none).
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
 * @param {{ shard?: { index: number, count: number } | null, tdd?: string[] | null, pullRequest?: boolean, tests?: boolean, changed?: string | null }} [options]
 * @returns {string[][]}
 *
 * name, then the script and its arguments, run with this node.
 * `changed` is a git ref (`--changed`, #4041): only the tests related to files changed since it.
 * `tests: false` leaves the quick tests out (`--no-tests`, #3805).
 * `tdd` is the arguments after `--tdd` (null: not asked for); `pullRequest` is a PR's CI run.
 */
export function planTasks({
	shard = null,
	tdd = null,
	pullRequest = false,
	tests = true,
	changed = null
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
		`tests${shard ? ` ${shard.index}/${shard.count}` : ''}${changed ? ' changed since ' + changed : ''} (no bakes or sweeps)`,
		'tools/vitest.mjs',
		'run',
		'--passWithNoTests',
		'--exclude',
		'**/*.bake.test.ts',
		'--exclude',
		'**/*.sweep.test.ts',
		...(shard ? ['--shard', `${shard.index}/${shard.count}`] : []),
		...(changed ? ['--changed', changed] : [])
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
