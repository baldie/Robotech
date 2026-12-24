import { readFileSync, statSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importClosure } from '../../../tools/ci/scope.ts';
import { EXPERIMENTS, experimentSearch, loadExperiments } from '../experiments';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (path: string): string | null => {
	try {
		const full = posix.join(ROOT, path);
		return statSync(full).isFile() ? readFileSync(full, 'utf8') : null;
	} catch {
		return null;
	}
};

/**
 * "Run the game in the background" (`?netpipe=worker`) is gone (#2847): what is
 * left of it is links and picks saved in browsers, which start the normal game.
 */
describe('an old link or saved pick for the background option (#2847)', () => {
	it('the menu does not offer it', () => {
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('netpipe');
	});

	it('a saved pick is forgotten, and adds nothing to the link the game boots with', () => {
		const store = { getItem: () => JSON.stringify({ netpipe: 'worker' }), setItem: () => {} };
		expect(loadExperiments(store)).toEqual({});
		expect(experimentSearch('?biome=city', { netpipe: 'worker' })).toBe('?biome=city');
	});

	it('nothing the page loads reads the word: single player has the one server, on its own thread', () => {
		const loaded = [...importClosure(['src/main.ts'], read, true)];
		expect(loaded).toContain('src/core/net/transport.ts');
		expect(loaded.filter((f) => /netpipe|server\.worker/i.test(read(f) ?? ''))).toEqual([]);
		expect(read('src/main.ts')).toMatch(/createNetClient\(createLoopback\(createLocalServer\(/);
	});
});
