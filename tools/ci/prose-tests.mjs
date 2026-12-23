// The tests that read prose (#2803). A docs-only PR runs `npm run lint` and
// nothing else, so `lint` ends with these: a retired board term under docs/,
// or a CLAUDE.md over its word cap, fails the PR instead of main. Add a test
// here when it reads docs, specs or the cut list. Plain node, no shell.
import process from 'node:process';
import { spawnSync } from 'node:child_process';

export const PROSE_TESTS = [
	'tools/autonomy/no-kanban.test.ts',
	'tools/claude-md.test.ts',
	'tools/autonomy/planned.test.ts'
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
