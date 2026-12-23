// The boot-chunk guard (#1559; multiplayer spec §10, phase 1a's "Guard", and
// §11 rule 6). Single player's first load must not grow by a byte of
// multiplayer code: the tracer (core/net/mp, render/mp) and the server
// (src/server) load in their own chunks, and only on a debug word
// (`?mpghosts=N`, core/net/mpGhosts, which is the one piece the page must read
// at boot). Two checks share these functions:
//
//   - `bootChunk.test.ts`, in ci:fast: the static import closure of
//     src/boot.ts and src/main.ts, walked from the source, holds no
//     multiplayer module.
//   - `bootChunkGuard()` (boot-chunk-plugin.ts), in every `vite build`: the
//     entry chunk, main.ts's chunk and every chunk they import statically
//     (what the page fetches before the game can draw) hold no multiplayer
//     module, and their bytes stay inside `boot-chunk.json`.
//
// Kept apart from Vite so it can be unit tested.

/** A multiplayer module: the tracer's room and client, its page side, the server. */
const MULTIPLAYER = [
	/(^|\/)src\/core\/net\/mp\//,
	/(^|\/)src\/render\/mp\//,
	/(^|\/)src\/server\//,
	/(^|\/)multiplayer(\/|\.|-|$)/i
];

export function isMultiplayer(id: string): boolean {
	const path = id.replace(/\\/g, '/');
	return MULTIPLAYER.some((re) => re.test(path));
}

/**
 * The relative modules a source file imports for their values, in order:
 * `import x from`, `import { a } from`, `import './side'`, `export … from`.
 * Type-only imports and exports are erased (`verbatimModuleSyntax`), and a
 * dynamic `import()` is its own chunk, so neither counts.
 */
export function staticImports(source: string): string[] {
	const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
	const out: string[] = [];
	const re =
		/^[ \t]*(?:import[ \t]+(type[ \t]+)?(?:[\w*{][^;]*?[ \t\n]from[ \t]*)?|export[ \t]+(type[ \t]+)?[*{][^;]*?[ \t\n]from[ \t]*)['"](\.{1,2}\/[^'"]+)['"]/gm;
	for (const m of code.matchAll(re)) if (!m[1] && !m[2]) out.push(m[3]!);
	return out;
}

/** Joins a relative specifier onto the importing file's folder (posix, repo-relative). */
function join(from: string, spec: string): string {
	const parts = from.split('/').slice(0, -1);
	for (const part of spec.split('/')) {
		if (part === '..') parts.pop();
		else if (part !== '.') parts.push(part);
	}
	return parts.join('/');
}

/**
 * Every module the page holds before `entry` runs, walked from the source:
 * `entry` and what it imports statically, transitively, repo-relative.
 * `read` returns a file's text, or null when there is none; a specifier
 * resolves as written, then with `.ts`, then as a folder's `index.ts`.
 * A file that is not TypeScript (a stylesheet, JSON) is listed, not read.
 */
export function staticClosure(entry: string, read: (path: string) => string | null): string[] {
	const seen = new Set<string>();
	const walk = (file: string) => {
		if (seen.has(file)) return;
		seen.add(file);
		if (!/\.[cm]?[jt]sx?$/.test(file)) return;
		const source = read(file);
		if (source === null) return;
		for (const spec of staticImports(source)) {
			const base = join(file, spec);
			const found = [base, `${base}.ts`, `${base}/index.ts`].find((p) => read(p) !== null);
			walk(found ?? base);
		}
	};
	walk(entry);
	return [...seen];
}

/** What the guard needs of a built chunk (a Rollup / Rolldown `OutputChunk`). */
export interface BuiltChunk {
	readonly fileName: string;
	readonly isEntry: boolean;
	/** The module the chunk stands for, if it stands for one. */
	readonly facadeModuleId: string | null;
	/** Chunks it imports statically. */
	readonly imports: readonly string[];
	readonly moduleIds: readonly string[];
	readonly code: string;
}

/**
 * The modules the page loads at once besides its entry: index.html's entry is
 * src/boot.ts (#1429), whose first act is `import('./main')`.
 */
export const BOOT_ROOTS = ['src/boot.ts', 'src/main.ts'];

const isBootRoot = (c: BuiltChunk) =>
	c.isEntry ||
	BOOT_ROOTS.some((root) => (c.facadeModuleId ?? '').replace(/\\/g, '/').endsWith(`/${root}`));

/**
 * The page's boot: the entry chunks and src/main.ts's chunk, and every chunk
 * they import statically, transitively. A chunk only reached by another
 * dynamic `import()` is not in it.
 */
export function bootChunks(chunks: readonly BuiltChunk[]): BuiltChunk[] {
	const byName = new Map(chunks.map((c) => [c.fileName, c]));
	const seen = new Set<string>();
	const walk = (name: string) => {
		if (seen.has(name) || !byName.has(name)) return;
		seen.add(name);
		for (const next of byName.get(name)!.imports) walk(next);
	};
	for (const c of chunks) if (isBootRoot(c)) walk(c.fileName);
	return chunks.filter((c) => seen.has(c.fileName));
}

/** The boot's size and the multiplayer modules in it. */
export interface BootMeasure {
	/** Bytes of the boot chunks' code, before compression, the baked build info not counted. */
	readonly bytes: number;
	/** Multiplayer modules in a boot chunk, sorted. */
	readonly multiplayer: readonly string[];
}

/**
 * The build info baked into the bundle (`bakedBuild` in tools/build-info-plugin.ts):
 * `JSON.parse("{\"known\":…")` in whichever quote the minifier chose. It holds
 * the last merges' titles and times, so its size changes with every merge and
 * says nothing about the code (#2784).
 */
export const BAKED_BUILD =
	/JSON\.parse\((["'`])\{\\?["']known\\?["']:(?:\\[\s\S]|(?!\1)[^\\])*\1\)/g;

/** What the page's code costs: the code with the baked build info taken out. */
export const codeBytes = (code: string): number =>
	new TextEncoder().encode(code.replace(BAKED_BUILD, '')).length;

export function measureBoot(chunks: readonly BuiltChunk[]): BootMeasure {
	const boot = bootChunks(chunks);
	const bytes = boot.reduce((sum, c) => sum + codeBytes(c.code), 0);
	const multiplayer = [...new Set(boot.flatMap((c) => c.moduleIds.filter(isMultiplayer)))].sort();
	return { bytes, multiplayer };
}

/** What `tools/budget/boot-chunk.json` holds. */
export interface BootBudget {
	/** The boot chunks' bytes before compression, at the last measurement plus the margin. */
	readonly bytes: number;
}

/** The margin a new budget takes over today's bytes, as the first-play budget's (#1432). */
export const BOOT_MARGIN = 0.1;

export function makeBootBudget(m: BootMeasure, margin = BOOT_MARGIN): BootBudget {
	return { bytes: Math.ceil(m.bytes * (1 + margin)) };
}

export interface BootVerdict {
	readonly ok: boolean;
	/** One line per thing wrong, then how to put it right. */
	readonly lines: readonly string[];
}

export function judgeBoot(m: BootMeasure, budget: BootBudget): BootVerdict {
	const lines: string[] = [];
	if (m.multiplayer.length)
		lines.push(
			`Multiplayer code is in the boot chunk (#1559): ${m.multiplayer.join(', ')}.`,
			'Single player must not load it: import it with a dynamic import() behind its debug word (core/net/mpGhosts).'
		);
	if (m.bytes > budget.bytes)
		lines.push(
			`The boot chunk is ${m.bytes} bytes, over its budget of ${budget.bytes} (tools/budget/boot-chunk.json, #1559).`,
			'Move what the first frame does not need behind a dynamic import(), or, if the growth is worth it,',
			'take the new figure with `BOOT_CHUNK_UPDATE=1 npm run build` and say why in the PR.'
		);
	return { ok: lines.length === 0, lines };
}
