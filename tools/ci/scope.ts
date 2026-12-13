// What a pull request has to re-check (#287). The per-PR gate skips two slow
// tiers when a change cannot reach them:
//
//   visual  the screenshot job: runs when the built game or its harness could
//           change, i.e. src/, public/, index.html, the build config, the deps,
//           tools/visual and tools/release, or any file the game imports from
//           tools/ (src reaches into tools/, so a glob alone would miss those).
//   assets  the tests that bake real models (`*.bake.test.ts`), `npm run
//           assets` and `assets:verify`: runs when the pipeline, its inputs
//           (assets/), its committed output (public/assets, public/decoders),
//           the deps, or any file the pipeline or those tests import changed.
//           The rest of tools/assets' tests are cheap and run in ci:fast. The
//           raw sources live in Git LFS (#814), so this tier is the only part
//           of the gate that downloads them: any test that reads one is a
//           `.bake` test, wherever it lives, and ci:fast never reads LFS.
//
// Never skipped: the sweeps (`*.sweep.test.ts`, #472), the exhaustive cases
// behind a ci:fast test's sample. They read only the game's own code, so they
// run on every PR, in the `ci sweep` shards beside ci:fast. A test that bakes real models is a
// `.bake` test, never a `.sweep` one. The checks a test and its sweep share
// (`*.checks.ts`) count as tests: no part of the game.
//
// Anything that is not a pull request (a push to main) runs everything, and so
// does a change to the gate itself or a diff this cannot read. A skipped tier
// still reports success, so a required check is never left missing.
//
// Runs on plain Node 26 (erasable TypeScript, node: only), before `npm ci`:
//
//   node tools/ci/scope.ts                 diff the PR's merge commit (HEAD^1..HEAD)
//   node tools/ci/scope.ts --files a b     scope a given list
//
// Appends visual=true|false and assets=true|false to $GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface Scope {
	visual: boolean;
	assets: boolean;
}

export interface Closures {
	visual: ReadonlySet<string>;
	assets: ReadonlySet<string>;
}

/** The gate itself: a change here re-runs everything. */
const GATE = [/^\.github\/workflows\/ci\.yml$/, /^tools\/ci\//];

/** Shared by both tiers: the deps and the compiler. */
const DEPS = [/^package(-lock)?\.json$/, /^tsconfig[^/]*\.json$/];

const VISUAL = [
	...DEPS,
	// A test, or the checks two test files share (`*.checks.ts`, #472), is no part of the game.
	/^src\/(?!.*\.(test|checks)\.ts$)/,
	/^public\//,
	/^index\.html$/,
	/^vite\.config\.ts$/,
	/^CREDITS\.md$/,
	/^tools\/visual\//,
	/^tools\/release\//
];

const ASSETS = [
	...DEPS,
	/^tools\/assets\//,
	/^assets\//,
	/^public\/assets\//,
	/^public\/decoders\//,
	/^vitest\.config\.ts$/,
	/^tools\/vitest/
];

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g;

/** Repo-relative, forward-slashed. Returns the file the specifier names, or null. */
function resolveSpecifier(
	from: string,
	spec: string,
	read: (path: string) => string | null
): string | null {
	const bare = spec.replace(/\?.*$/, '');
	const base = posix.normalize(posix.join(posix.dirname(from), bare));
	const tries = [base, `${base}.ts`, `${base}/index.ts`, base.replace(/\.js$/, '.ts')];
	return tries.find((p) => read(p) !== null) ?? null;
}

/** Every file reachable from `roots` by relative static or dynamic imports. */
export function importClosure(
	roots: readonly string[],
	read: (path: string) => string | null
): Set<string> {
	const seen = new Set<string>();
	const stack = [...roots];
	while (stack.length > 0) {
		const file = stack.pop()!;
		if (seen.has(file)) continue;
		const source = read(file);
		if (source === null) continue;
		seen.add(file);
		if (!/\.(m?[jt]s)$/.test(file)) continue;
		for (const m of source.matchAll(SPECIFIER)) {
			const target = resolveSpecifier(file, m[1]!, read);
			if (target !== null) stack.push(target);
		}
	}
	return seen;
}

export function scopeFor(files: readonly string[], closures: Closures): Scope {
	if (files.length === 0 || files.some((f) => GATE.some((g) => g.test(f)))) {
		return { visual: true, assets: true };
	}
	const hit = (globs: RegExp[], closure: ReadonlySet<string>) =>
		files.some((f) => closure.has(f) || globs.some((g) => g.test(f)));
	return { visual: hit(VISUAL, closures.visual), assets: hit(ASSETS, closures.assets) };
}

function walk(root: string, dir: string): string[] {
	const out: string[] = [];
	for (const e of readdirSync(posix.join(root, dir), { withFileTypes: true })) {
		const rel = `${dir}/${e.name}`;
		if (e.isDirectory()) out.push(...walk(root, rel));
		else if (/\.m?[jt]s$/.test(e.name)) out.push(rel);
	}
	return out;
}

/** The two closures for the repo at `root`, from the game's and the pipeline's own files. */
export function repoScope(root: string): { visual: Set<string>; assets: Set<string> } {
	const read = (path: string): string | null => {
		try {
			const full = posix.join(root, path);
			return statSync(full).isFile() ? readFileSync(full, 'utf8') : null;
		} catch {
			return null;
		}
	};
	const notTest = (f: string) => !f.endsWith('.test.ts') && !f.endsWith('.checks.ts');
	const game = [
		...walk(root, 'src').filter(notTest),
		...walk(root, 'tools/visual').filter(notTest),
		...walk(root, 'tools/release').filter(notTest),
		'vite.config.ts'
	];
	return {
		visual: importClosure(game, read),
		// Every `.bake` test, wherever it lives: the ones outside tools/assets
		// read raw sources too (Git LFS, #814), so what they import is the tier's.
		assets: importClosure(
			[
				...walk(root, 'tools/assets').filter(notTest),
				...[...walk(root, 'src'), ...walk(root, 'tools')].filter((f) => f.endsWith('.bake.test.ts'))
			],
			read
		)
	};
}

function changedFiles(): string[] {
	const out = execFileSync('git', ['diff', '--name-only', '--no-renames', 'HEAD^1', 'HEAD'], {
		encoding: 'utf8'
	});
	return out.split('\n').filter((l) => l.trim() !== '');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const args = process.argv.slice(2);
	let scope: Scope = { visual: true, assets: true };
	let why = `${process.env.GITHUB_EVENT_NAME ?? 'local'}: not a pull request, everything runs`;
	const at = args.indexOf('--files');
	if (at >= 0 || process.env.GITHUB_EVENT_NAME === 'pull_request') {
		try {
			const files = at >= 0 ? args.slice(at + 1) : changedFiles();
			const root = process.cwd().replaceAll('\\', '/');
			scope = scopeFor(files, repoScope(root));
			why = `${files.length} changed file(s):\n  ${files.join('\n  ')}`;
		} catch (e) {
			why = `could not read the diff, everything runs: ${(e as Error).message}`;
		}
	}
	console.log(why);
	const lines = `visual=${scope.visual}\nassets=${scope.assets}\n`;
	console.log(lines.trim());
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines);
}
