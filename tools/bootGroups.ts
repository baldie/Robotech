// The boot's code in two files instead of two hundred (#3896).
//
// Every `import()` in the game splits what it shares with the boot into chunks
// of its own, so the boot grew to 206 files that are always fetched together.
// Over a slow phone's line a file costs a round trip whatever its size, and
// asking for those 206 took longer than sending them. Here everything main.ts
// imports statically goes into two chunks: the libraries, which change only
// with the lockfile, and the game's own code.
//
// Only modules the boot loads anyway are taken, so nothing lazy moves into it.
import { BOOT_ROOTS } from './budget/bootChunk.ts';

/** What this reads of the bundler's module graph (Rolldown's `ChunkingContext`). */
export interface ModuleGraph {
	getModuleInfo(id: string): { readonly importedIds: readonly string[] } | null;
}

const posix = (id: string) => id.replace(/\\/g, '/');

/** `roots` and everything they import statically, transitively. */
export function closureOf(roots: readonly string[], graph: ModuleGraph): Set<string> {
	const seen = new Set(roots);
	for (const id of seen)
		for (const next of graph.getModuleInfo(id)?.importedIds ?? []) seen.add(next);
	return seen;
}

/**
 * The build's `codeSplitting.groups`: `boot-lib`, then `boot-game`. The
 * libraries go first because a group also takes what its modules import.
 * main.ts keeps its own chunk, and so does what the page's entry (src/boot.ts)
 * needs, which must stay small to catch a failed boot. `root` is the repo's folder.
 */
export function bootGroups(root: string) {
	const [entry, main] = BOOT_ROOTS.map((file) => `${posix(root).replace(/\/$/, '')}/${file}`);
	let known: { graph: ModuleGraph; boot: Set<string>; first: Set<string> } | null = null;
	const inBoot = (id: string, graph: ModuleGraph) => {
		if (known?.graph !== graph)
			known = { graph, boot: closureOf([main!], graph), first: closureOf([entry!], graph) };
		return posix(id) !== main && known.boot.has(id) && !known.first.has(id);
	};
	const isLib = (id: string) => posix(id).includes('/node_modules/');
	return [
		{
			debugName: 'boot-lib',
			priority: 2,
			name: (id: string, graph: ModuleGraph) => (isLib(id) && inBoot(id, graph) ? 'boot-lib' : null)
		},
		{
			debugName: 'boot-game',
			priority: 1,
			name: (id: string, graph: ModuleGraph) => (inBoot(id, graph) ? 'boot-game' : null)
		}
	];
}
