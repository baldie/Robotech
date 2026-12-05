import { execFileSync } from 'node:child_process';

/**
 * Decisions/0006 commits the processed output instead of building it on deploy,
 * which is only safe while the committed bytes are what the pipeline produces.
 * Run straight after `npm run assets`: any difference from HEAD means they have
 * drifted. `git diff --exit-code` is not enough on its own — it is blind to
 * files the pipeline newly creates, which are untracked rather than modified.
 */
const out = execFileSync(
	'git',
	['status', '--porcelain', '--untracked-files=all', '--', 'public/assets'],
	{ encoding: 'utf8' }
).trim();

if (out) {
	console.error(`assets: public/assets differs from what is committed:\n${out}`);
	console.error('assets: re-run `npm run assets` and commit the result (see Decisions/0006).');
	process.exitCode = 1;
}
