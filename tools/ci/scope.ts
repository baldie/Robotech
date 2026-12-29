// What a pull request has to re-check (#287, #1118). The per-PR gate runs a
// slow tier only when a change can reach it:
//
//   visual  the screenshot job: runs when the built game or its harness could
//           change what a shot shows, i.e. src/, public/, index.html, the build
//           config, the deps, tools/visual and tools/release, or any file the
//           game imports from tools/ (src reaches into tools/, so a glob alone
//           would miss those). Never for a pixel-inert file (below).
//   assets  the tests that bake real models (`*.bake.test.ts`), `npm run
//           assets` and `assets:verify`: runs when the pipeline, its inputs
//           (assets/), its committed output (public/assets, public/decoders),
//           the deps, or any file the pipeline or those tests import changed.
//           The rest of tools/assets' tests are cheap and run in ci:fast. The
//           raw sources live in Git LFS (#814), so this tier is the only part
//           of the gate that downloads them: any test that reads one is a
//           `.bake` test, wherever it lives, and ci:fast never reads LFS.
//   sweeps  the exhaustive cases behind a ci:fast test's sample
//           (`*.sweep.test.ts`, #472): only the sweep files whose import
//           closure holds a changed file, run in the `ci sweep` shards. The deps, the compiler and the Vitest
//           config reach every sweep, so a change to them runs them all. Main
//           runs every sweep on every push, so nothing exhaustive is lost.
//   code    false for a docs-only PR (prose, docs/, Decisions/): `ci` then
//           runs format and lint only, and no tier above.
//
// Pixel-inert (#1118): the shots are silent (tools/visual/capture.ts steps a
// fake clock and screenshots; nothing listens), so sound, prose and agent
// tooling cannot move a pixel. An inert file never triggers visual on its own,
// even when the game imports it. The exception is computed, not listed: a file
// that drawing code reads a value from (the car alarm's clips and loop points
// time the hazard lamps; the film clips time the cassette insert; the mute
// prefs label the menu's mute buttons) is not inert. Only the sound wiring
// (src/main.ts handing values to the sound players, src/ui/*Audio.ts) is
// trusted not to draw with what it imports from the audio layer.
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
// Appends visual, assets and code (true|false) and sweeps (all | none | the
// sweep files, space-separated) to $GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface Scope {
	visual: boolean;
	assets: boolean;
	/** False when every changed file is prose: format and lint only. */
	code: boolean;
	/** The sweep files to run, or every one. */
	sweeps: 'all' | string[];
}

export interface Closures {
	visual: ReadonlySet<string>;
	assets: ReadonlySet<string>;
	/** Files drawing code reads a value from: never pixel-inert, whatever their path. */
	pixels: ReadonlySet<string>;
	/** Each sweep file, and every file it imports. */
	sweeps: ReadonlyMap<string, ReadonlySet<string>>;
}

/** The gate itself: a change here re-runs everything. */
const GATE = [/^\.github\/workflows\/ci\.yml$/, /^tools\/ci\//];

/** Shared by every tier: the deps and the compiler. */
const DEPS = [/^package(-lock)?\.json$/, /^tsconfig[^/]*\.json$/];

/** The test runner's own setup: reaches every test, so every sweep. */
const RUNNER = [/^vitest\.config\.ts$/, /^tools\/vitest/];

/** A test, or the checks two test files share (`*.checks.ts`, #472): no part of the game. */
const TEST = /\.(test|checks)\.ts$/;

const VISUAL = [
	...DEPS,
	/^src\//,
	/^public\//,
	/^index\.html$/,
	/^vite\.config\.ts$/,
	/^tools\/visual\//,
	/^tools\/release\//
];

/**
 * Cannot change a pixel of a shot (#1118): the shots are silent, and prose and
 * agent tooling are not built. Minus `Closures.pixels`, which drawing code reads.
 */
const PIXEL_INERT = [
	/^src\/core\/audio\//,
	/^public\/audio\//,
	/^assets\/audio\//,
	/^tools\/audio\//,
	// The headless audio check (#109): it plays the build, it takes no shot.
	/^tools\/release\/audio-/,
	/^tools\/autonomy\//,
	/^docs\//,
	/^Decisions\//,
	// Served as credits.txt, one click from the menu; no shot opens it.
	/^CREDITS\.md$/,
	/^(?!src\/).*\.md$/,
	TEST
];

/**
 * Prose: a PR of nothing else runs format and lint only. Not CREDITS.md (the
 * build serves it, credits:verify checks it), nor a .md the game or the asset
 * pipeline ships (src/, public/, assets/ copies its licences and readmes).
 */
const DOCS = [/^(?!src\/|public\/|assets\/|CREDITS\.md$).*\.md$/, /^docs\//, /^Decisions\//];

const ASSETS = [
	...DEPS,
	...RUNNER,
	/^tools\/assets\//,
	/^assets\//,
	/^public\/assets\//,
	/^public\/decoders\//
];

/** The sound wiring: it hands what it imports from the audio layer to the players, never to a pixel. */
const WIRING = [
	/^src\/main\.ts$/,
	/^src\/ui\/[A-Za-z]+Audio(\.wire)?\.ts$/,
	/^src\/ui\/soundWires\.ts$/
];

/** A sound file, which the game imports only as a URL for a player. */
const SOUND = /\.(ogg|m4a|mp3|wav)$/;

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g;

/** `import type … from` and `export type … from`: no value crosses. */
const TYPE_ONLY = /\b(?:import|export)\s+type\s+[^'";=]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]/g;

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

/** The relative specifiers `source` imports; with `values`, only those a value crosses. */
function specifiers(source: string, values: boolean): string[] {
	const all = [...source.matchAll(SPECIFIER)].map((m) => m[1]!);
	if (!values) return all;
	const typed = new Map<string, number>();
	for (const m of source.matchAll(TYPE_ONLY)) typed.set(m[1]!, (typed.get(m[1]!) ?? 0) + 1);
	// A specifier is type-only when every import of it is.
	const count = (spec: string) => all.filter((s) => s === spec).length;
	return all.filter((spec) => count(spec) > (typed.get(spec) ?? 0));
}

/**
 * Every file reachable from `roots` by relative static or dynamic imports.
 * With `values`, only through imports a value crosses (`import type` is skipped).
 */
export function importClosure(
	roots: readonly string[],
	read: (path: string) => string | null,
	values = false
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
		for (const spec of specifiers(source, values)) {
			const target = resolveSpecifier(file, spec, read);
			if (target !== null) stack.push(target);
		}
	}
	return seen;
}

const matches = (globs: readonly RegExp[], f: string) => globs.some((g) => g.test(f));

/** True when `f` cannot change a pixel of a shot. */
export function pixelInert(f: string, pixels: ReadonlySet<string>): boolean {
	return matches(PIXEL_INERT, f) && !pixels.has(f);
}

export function scopeFor(files: readonly string[], closures: Closures): Scope {
	if (files.length === 0 || files.some((f) => matches(GATE, f))) {
		return { visual: true, assets: true, code: true, sweeps: 'all' };
	}
	if (files.every((f) => matches(DOCS, f))) {
		return { visual: false, assets: false, code: false, sweeps: [] };
	}
	const visual = files.some(
		(f) =>
			!pixelInert(f, closures.pixels) &&
			(closures.visual.has(f) || (matches(VISUAL, f) && !TEST.test(f)))
	);
	const assets = files.some((f) => closures.assets.has(f) || matches(ASSETS, f));
	const sweeps = files.some((f) => matches(DEPS, f) || matches(RUNNER, f))
		? 'all'
		: [...closures.sweeps]
				.filter(([, closure]) => files.some((f) => closure.has(f)))
				.map(([sweep]) => sweep)
				.sort();
	return { visual, assets, code: true, sweeps };
}

function walkTree(root: string, dir: string): string[] {
	const out: string[] = [];
	for (const e of readdirSync(posix.join(root, dir), { withFileTypes: true })) {
		const rel = `${dir}/${e.name}`;
		if (e.isDirectory()) out.push(...walkTree(root, rel));
		else if (/\.m?[jt]s$/.test(e.name)) out.push(rel);
	}
	return out;
}

/** The closures for the repo at `root`, from the game's, the pipeline's and the sweeps' own files. */
export function repoScope(root: string): Closures {
	// Each file is read once: the closures overlap (every sweep's walks much of
	// src again) and each import probes up to four paths. Uncached, the test of
	// this timed out under a loaded ci:fast (#1356).
	const cache = new Map<string, string | null>();
	const read = (path: string): string | null => {
		const hit = cache.get(path);
		if (hit !== undefined) return hit;
		let text: string | null;
		try {
			const full = posix.join(root, path);
			text = statSync(full).isFile() ? readFileSync(full, 'utf8') : null;
		} catch {
			text = null;
		}
		cache.set(path, text);
		return text;
	};
	const walked = new Map<string, string[]>();
	const walk = (dir: string): string[] => {
		let files = walked.get(dir);
		if (!files) walked.set(dir, (files = walkTree(root, dir)));
		return files;
	};
	const notTest = (f: string) => !TEST.test(f);
	const game = [
		...walk('src').filter(notTest),
		...walk('tools/visual').filter(notTest),
		...walk('tools/release').filter(notTest),
		'vite.config.ts'
	];
	const visual = importClosure(game, read);
	// What draws: every game file but the inert ones and the sound wiring. What
	// they read a value from, at any depth, can move a pixel.
	const drawing = [...visual].filter(
		(f) => !matches(PIXEL_INERT, f) && !matches(WIRING, f) && /\.m?[jt]s$/.test(f)
	);
	const pixels = new Set<string>();
	for (const f of drawing) {
		for (const spec of specifiers(read(f) ?? '', true)) {
			const target = resolveSpecifier(f, spec, read);
			// A sound file's URL is a string to a player: the sound cannot draw.
			if (target !== null && matches(PIXEL_INERT, target) && !SOUND.test(target))
				pixels.add(target);
		}
	}
	const sweeps = new Map<string, Set<string>>();
	for (const f of [...walk('src'), ...walk('tools')]) {
		if (f.endsWith('.sweep.test.ts')) sweeps.set(f, importClosure([f], read));
	}
	return {
		visual,
		pixels: importClosure([...pixels], read, true),
		// Every `.bake` test, wherever it lives: the ones outside tools/assets
		// read raw sources too (Git LFS, #814), so what they import is the tier's.
		assets: importClosure(
			[
				...walk('tools/assets').filter(notTest),
				...[...walk('src'), ...walk('tools')].filter((f) => f.endsWith('.bake.test.ts'))
			],
			read
		),
		sweeps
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
	let scope: Scope = { visual: true, assets: true, code: true, sweeps: 'all' };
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
	const sweeps =
		scope.sweeps === 'all' ? 'all' : scope.sweeps.length === 0 ? 'none' : scope.sweeps.join(' ');
	const lines = `visual=${scope.visual}\nassets=${scope.assets}\ncode=${scope.code}\nsweeps=${sweeps}\n`;
	console.log(lines.trim());
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines);
}
