import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Holds `CREDITS.md`'s own claim that it "ships with the game and must stay
 * reachable from the UI".
 *
 * It did not. The file sat at the repo root, outside `public/`, linked from
 * nothing, and no check would have noticed if the sentence were false - which
 * is the whole reason this file exists. The CC-BY-4.0 substance was already
 * met by `checkCredit` enforcing a byte-identical `license.txt` beside every
 * model, so this was a broken stated requirement rather than a licence breach;
 * it is still worth closing, because attribution one click from the game is
 * the right end state for a project built on four CC-BY models.
 *
 * Two things have to be true after a build, and both can rot silently:
 *   - `dist/credits.txt` exists and is byte-identical to `CREDITS.md`, so what
 *     is served cannot drift from the file agents are told to edit;
 *   - `dist/index.html` links to it, so "reachable from the UI" means
 *     something.
 *
 * Returns the problems found; empty means the claim holds.
 */
export function findCreditsProblems(repoDir: string): string[] {
	const problems: string[] = [];

	const source = readFileSync(resolve(repoDir, 'CREDITS.md'));
	let served: Buffer | undefined;
	try {
		served = readFileSync(resolve(repoDir, 'dist', 'credits.txt'));
	} catch {
		problems.push(
			'dist/credits.txt is missing. The credits plugin in vite.config.ts should emit it.'
		);
	}
	if (served && !served.equals(source)) {
		problems.push(
			`dist/credits.txt is not byte-identical to CREDITS.md ` +
				`(${served.length} bytes served vs ${source.length} at the root).`
		);
	}

	let html = '';
	try {
		html = readFileSync(resolve(repoDir, 'dist', 'index.html'), 'utf8');
	} catch {
		problems.push('dist/index.html is missing, so nothing can link the credits.');
	}
	if (html && !html.includes('credits.txt')) {
		problems.push(
			'dist/index.html does not link credits.txt, so CREDITS.md is not reachable from the UI.'
		);
	}

	return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const repoRoot = resolve(fileURLToPath(import.meta.url), '../..');
	const problems = findCreditsProblems(repoRoot);
	if (problems.length > 0) {
		console.error(`credits: the attribution CREDITS.md promises is not in the build:`);
		for (const problem of problems) console.error(`  - ${problem}`);
		process.exitCode = 1;
	}
}
