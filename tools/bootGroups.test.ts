import { describe, expect, it } from 'vitest';
import { bootGroups, closureOf, type ModuleGraph } from './bootGroups.ts';

/** A module graph from `file: what it imports statically`. */
const graphOf = (imports: Record<string, readonly string[]>): ModuleGraph => ({
	getModuleInfo: (id) => (imports[id] ? { importedIds: imports[id] } : null)
});

const LIB = '/repo/node_modules/@babylonjs/core/scene.js';
const graph = graphOf({
	'/repo/src/boot.ts': ['/repo/src/ui/crash.ts'],
	'/repo/src/ui/crash.ts': [],
	'/repo/src/main.ts': ['/repo/src/core/run.ts', '/repo/src/ui/crash.ts', LIB],
	'/repo/src/core/run.ts': ['/repo/src/core/math.ts'],
	'/repo/src/core/math.ts': ['/repo/src/core/run.ts'],
	[LIB]: [],
	'/repo/src/render/city/biome.ts': ['/repo/src/core/math.ts']
});

/** The chunk a module lands in: the first group, by priority, that names it. */
function chunkOf(id: string, root = '/repo'): string | null {
	const groups = bootGroups(root).sort((a, b) => b.priority - a.priority);
	for (const group of groups) {
		const name = group.name(id, graph);
		if (name) return name;
	}
	return null;
}

describe('the boot in a few files (#3896)', () => {
	it('puts what main.ts imports, however deep, in one game chunk', () => {
		expect(chunkOf('/repo/src/core/run.ts')).toBe('boot-game');
		expect(chunkOf('/repo/src/core/math.ts')).toBe('boot-game');
	});

	it('keeps the libraries apart from the game', () => {
		expect(chunkOf(LIB)).toBe('boot-lib');
	});

	it('leaves a module only an import() reaches out of the boot', () => {
		expect(chunkOf('/repo/src/render/city/biome.ts')).toBeNull();
	});

	it("leaves main.ts and the page's entry their own chunks", () => {
		expect(chunkOf('/repo/src/main.ts')).toBeNull();
		expect(chunkOf('/repo/src/boot.ts')).toBeNull();
		expect(chunkOf('/repo/src/ui/crash.ts')).toBeNull();
	});

	it('reads a Windows repo folder', () => {
		const win = graphOf({
			'C:/repo/src/main.ts': ['C:/repo/src/core/run.ts'],
			'C:/repo/src/core/run.ts': []
		});
		const game = bootGroups('C:\\repo')[1]!;
		expect(game.name('C:/repo/src/core/run.ts', win)).toBe('boot-game');
	});

	it('walks a cycle once', () => {
		expect([...closureOf(['/repo/src/core/run.ts'], graph)]).toHaveLength(2);
	});
});
