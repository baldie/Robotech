// `npm run ci:fast` (#287): the gate an agent runs in its edit loop, and the
// first stage of CI's. Typecheck, format, lint and the tests, all at once,
// with nothing that bakes assets, builds, or renders.
//
// What it leaves to `npm run ci` (and to CI, which runs it on every PR): the
// tests that bake real models (`*.bake.test.ts`, `npm run test:bake`), the
// exhaustive sweeps behind a fast test's sample (`*.sweep.test.ts`, `npm run
// test:sweep`, #472), the asset pipeline and its drift check, the build,
// credits:verify, and the visual check. Run the full `npm run ci` before you push.
//
// Plain node, no loader: each tool is started by its own bin with this node, so
// nothing goes through a shell. Output is held per task and printed when the
// task ends, so the logs do not interleave. The caches live in
// node_modules/.cache, so a second run only re-checks what changed.
import { spawn } from 'node:child_process';
import process from 'node:process';

const CACHE = 'node_modules/.cache';

/** name, then the script and its arguments, run with this node. */
const TASKS = [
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
	],
	[
		'tests (no bakes or sweeps)',
		'tools/vitest.mjs',
		'run',
		'--passWithNoTests',
		'--exclude',
		'**/*.bake.test.ts',
		'--exclude',
		'**/*.sweep.test.ts'
	]
];

// The TDD gate (#1557, tools/ci/tdd-gate.ts): only on a pull request in CI,
// which hands it the PR's range and body, or locally with `--tdd` (the
// arguments after it go to the gate: `--base`, `--head`, `--body-file`). It
// fetches and makes worktrees, so the edit loop never pays for it.
const tdd = process.argv.indexOf('--tdd');
if (process.env.GITHUB_EVENT_NAME === 'pull_request' || tdd >= 0) {
	TASKS.push([
		'tdd gate',
		'--no-warnings',
		'tools/ci/tdd-gate.ts',
		...(tdd >= 0 ? process.argv.slice(tdd + 1) : [])
	]);
}

const started = Date.now();
const seconds = (since) => ((Date.now() - since) / 1000).toFixed(1);

const results = await Promise.all(
	TASKS.map(
		([name, ...args]) =>
			new Promise((resolve) => {
				const t0 = Date.now();
				const child = spawn(process.execPath, args, {
					env: { ...process.env, FORCE_COLOR: process.stdout.isTTY ? '1' : '0' }
				});
				let output = '';
				child.stdout.on('data', (d) => (output += d));
				child.stderr.on('data', (d) => (output += d));
				child.on('error', (e) => (output += String(e)));
				child.on('close', (code) => {
					const ok = code === 0;
					console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${seconds(t0)}s)`);
					if (!ok) console.log(output.trimEnd().replace(/^/gm, '     ') + '\n');
					resolve(ok);
				});
			})
	)
);

const failed = results.filter((ok) => !ok).length;
console.log(
	failed
		? `ci:fast: ${failed} of ${TASKS.length} failed (${seconds(started)}s)`
		: `ci:fast: all ${TASKS.length} passed (${seconds(started)}s). Before you push: npm run ci`
);
// Not process.exit(): on a pipe (CI) stdout is written asynchronously, and exiting
// at once cut a failing stage's output off before its failure was printed (#1315).
process.exitCode = failed ? 1 : 0;
