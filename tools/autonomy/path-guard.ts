// The `path-guard` check (#106, spec §5 step 10): fails when a pull request
// touches a path that only David merges. No model, no judgment: a list.
// Runs inside GitHub Actions with plain Node 26, so: erasable TypeScript only,
// node: built-ins only.
//
// CLI: `node tools/autonomy/path-guard.ts <files.json>`, where files.json is
// `gh api repos/<repo>/pulls/<n>/files --paginate --slurp` and CHANGED_FILES is
// the pull request's changed_files count. Exits 1 when a guarded path is
// touched or the list looks truncated.
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Folders guarded with everything under them. */
const GUARDED_DIRS = ['.github/', 'tools/autonomy/'];
/**
 * Files guarded at the repo root only. Not Taste.md: agents log unseen guesses
 * there (#256), and the reviewer fails any other edit to it.
 */
const GUARDED_FILES = ['CONSTITUTION.md', 'CLAUDE.md', 'AGENTS.md', 'Canon.md', 'vercel.json'];

/** Case-folded on purpose: on Windows `claude.md` would overwrite `CLAUDE.md`. */
export function isGuarded(path: string): boolean {
	const p = path.replace(/^\.\//, '').toLowerCase();
	return (
		GUARDED_DIRS.some((d) => p.startsWith(d.toLowerCase())) ||
		GUARDED_FILES.some((f) => p === f.toLowerCase())
	);
}

export function guardedPaths(paths: readonly string[]): string[] {
	return [...new Set(paths.filter(isGuarded))];
}

export interface PrFile {
	filename: string;
	previous_filename?: string;
}

export interface Judgement {
	ok: boolean;
	guarded: string[];
	reason?: string;
}

/** `pages` is the slurped files API; `changedFiles` is the PR's own count. */
export function judge(pages: readonly (readonly PrFile[])[], changedFiles: number): Judgement {
	const files = pages.flat();
	// The files API stops at 3000. A short list could hide a guarded path.
	if (!Number.isFinite(changedFiles) || files.length < changedFiles) {
		return {
			ok: false,
			guarded: [],
			reason: `The files API listed ${files.length} of ${changedFiles} changed files, so the guard cannot see them all. David merges this one by hand.`
		};
	}
	const touched = files.flatMap((f) =>
		f.previous_filename ? [f.filename, f.previous_filename] : [f.filename]
	);
	const guarded = guardedPaths(touched);
	return { ok: guarded.length === 0, guarded };
}

function main(): void {
	const file = process.argv[2];
	if (!file) {
		console.error('usage: path-guard.ts <files.json>  (CHANGED_FILES in the environment)');
		process.exitCode = 2;
		return;
	}
	const pages = JSON.parse(readFileSync(file, 'utf8')) as PrFile[][];
	const v = judge(pages, Number(process.env['CHANGED_FILES']));
	let text: string;
	if (v.reason) {
		text = v.reason;
	} else if (v.ok) {
		text = 'No guarded path touched. Auto-merge may take it once the other checks pass.';
	} else {
		text = [
			'This pull request touches guarded paths, so David merges it by hand:',
			...v.guarded.map((p) => `- \`${p}\``)
		].join('\n');
	}
	console.log(text);
	const summary = process.env['GITHUB_STEP_SUMMARY'];
	if (summary) appendFileSync(summary, `${text}\n`);
	if (!v.ok) {
		console.log(`::error title=path-guard::${v.reason ?? `Guarded: ${v.guarded.join(', ')}`}`);
		process.exitCode = 1;
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	main();
}
