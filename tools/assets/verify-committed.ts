import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkSealedOutput } from './sealed';

/**
 * Decisions/0006 commits the processed output instead of building it on deploy,
 * which is only safe while the committed bytes are what the pipeline produces.
 * `git diff --exit-code` is not enough on its own: it is blind to files the
 * pipeline newly creates, which are untracked rather than modified.
 *
 * Returns porcelain lines for everything under public/assets and public/decoders
 * (both written by `npm run assets`) that differs from HEAD (modified, deleted,
 * staged, untracked); empty means no drift. Throws if
 * git cannot be run, so a missing git can never read as "no drift".
 */
export function findDrift(repoDir: string): string[] {
	const out = execFileSync(
		'git',
		['status', '--porcelain', '--untracked-files=all', '--', 'public/assets', 'public/decoders'],
		{ cwd: repoDir, encoding: 'utf8' }
	);
	// Not trim(): porcelain lines start with a significant space (" M").
	return out.split('\n').filter((line) => line !== '');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const repoRoot = resolve(fileURLToPath(import.meta.url), '../../..');
	const drift = findDrift(repoRoot);
	if (drift.length > 0) {
		console.error(
			`assets: public/assets or public/decoders differs from what is committed:\n${drift.join('\n')}`
		);
		console.error('assets: re-run `npm run assets` and commit the result (see Decisions/0006).');
		process.exitCode = 1;
	}
	// A sealed model (#280) cannot be rebuilt here, its source being private: its
	// committed blob is held to sealed.json instead, and nothing readable may sit beside it.
	const sealed = await checkSealedOutput(join(repoRoot, 'public/assets'));
	if (sealed.length > 0) {
		console.error(`assets: public/assets/sealed does not match sealed.json:\n${sealed.join('\n')}`);
		console.error(
			'assets: re-bake it where its source is (assets/private.md) and commit the result.'
		);
		process.exitCode = 1;
	}
}
