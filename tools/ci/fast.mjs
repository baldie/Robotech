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

import {
	changedFiles,
	diskTests,
	parseChanged,
	parseNoTests,
	parseShard,
	planTasks
} from './fast-plan.mjs';

// `--shard <n>/<count>` (#3680) runs one slice of the quick tests, so CI can
// split them over machines; the other checks run on shard 1 only. Without it
// everything runs, as before. The plan is tools/ci/fast-plan.mjs.
// `--no-tests` (#3805) leaves the tests out: the merge sweep's refresh, whose
// push starts the PR's CI, which runs them.
const argv = process.argv.slice(2);
const tdd = argv.indexOf('--tdd');
let shard;
let noTests;
let changed;
try {
	// Whatever follows `--tdd` belongs to the gate.
	const own = tdd >= 0 ? argv.slice(0, tdd) : argv;
	shard = parseShard(own);
	noTests = parseNoTests(own);
	changed = parseChanged(own);
} catch (e) {
	console.error(`ci:fast: ${e.message}`);
	process.exit(2);
}
// `--changed` (#4310), the builder's loop: the quick tests whose imports reach a
// file changed since origin/main, and every one that reads the disk. The PR's CI
// runs them all. If origin/main cannot be compared, so does this, and says so.
const BASE = 'origin/main';
let related = null;
if (changed) {
	const files = changedFiles(BASE);
	const disk = diskTests();
	const list = [...new Set([...(files ?? []), ...disk])];
	// Windows takes no command line over 32,767 characters.
	const fits = process.platform !== 'win32' || list.join(' ').length < 30_000;
	if (files && fits) {
		related = list;
		console.log(
			`ci:fast --changed: ${files.length} changed file${files.length === 1 ? '' : 's'} since ${BASE}; running the tests that import them and the ${disk.length} that read the disk`
		);
	} else {
		const why = files ? `too many files changed since ${BASE}` : `cannot compare with ${BASE}`;
		console.log(`ci:fast --changed: ${why}; running every quick test`);
	}
}
const TASKS = planTasks({
	shard,
	related,
	tests: !noTests,
	tdd: tdd >= 0 ? argv.slice(tdd + 1) : null,
	pullRequest: process.env.GITHUB_EVENT_NAME === 'pull_request'
});
const NAME = shard
	? `ci:fast shard ${shard.index}/${shard.count}`
	: noTests
		? 'ci:fast --no-tests'
		: changed
			? 'ci:fast --changed'
			: 'ci:fast';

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
		? `${NAME}: ${failed} of ${TASKS.length} failed (${seconds(started)}s)`
		: shard
			? `${NAME}: all ${TASKS.length} passed (${seconds(started)}s). Only this shard's tests: the others run the rest`
			: noTests
				? `${NAME}: all ${TASKS.length} passed (${seconds(started)}s). No test ran`
				: related
					? `${NAME}: all ${TASKS.length} passed (${seconds(started)}s). Only the tests a change can reach: the PR's ci runs them all`
					: `${NAME}: all ${TASKS.length} passed (${seconds(started)}s). Before you push: npm run ci`
);
// Not process.exit(): on a pipe (CI) stdout is written asynchronously, and exiting
// at once cut a failing stage's output off before its failure was printed (#1315).
process.exitCode = failed ? 1 : 0;
