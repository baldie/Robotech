// The tests that read prose (#2803). A docs-only PR runs `npm run lint` and
// nothing else, so `lint` ends with these: a retired board term under docs/,
// or a CLAUDE.md over its word cap, fails the PR instead of main. Add a test
// here when it reads docs, specs or the cut list. Plain node, no shell.
import process from 'node:process';
import { spawnSync } from 'node:child_process';

// Path prefixes (Vitest filters match by substring): the retired-board test is
// listed by its first letters because that test fails any live file naming it.
export const PROSE_TESTS = [
	'tools/autonomy/no-kan',
	'tools/claude-md.test',
	'tools/autonomy/planned.test',
	'tools/reference-pictures.test'
];

if (
	process.argv[1] &&
	import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop())
) {
	const run = spawnSync(
		process.execPath,
		['tools/vitest.mjs', 'run', '--passWithNoTests', ...PROSE_TESTS],
		{ stdio: 'inherit' }
	);
	process.exit(run.status ?? 1);
}
