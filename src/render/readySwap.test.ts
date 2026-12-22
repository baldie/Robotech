import { describe, expect, it } from 'vitest';
import { swapWhenReady, type Swappable } from './readySwap';

/** A material whose shader is ready only after `after` asks, as a compile started by the first. */
function compiling(after: number): Swappable & { asked: number } {
	return {
		asked: 0,
		isReady() {
			this.asked++;
			return this.asked > after;
		}
	};
}

describe('swapWhenReady (#2458)', () => {
	it('keeps the old material on every mesh till the new one is compiled, then swaps them all at once', () => {
		const old = { isReady: () => true };
		const next = compiling(2);
		const tiles = [{ material: old as unknown }, { material: old as unknown }];
		// The first frames: still compiling, so the tiles draw the city's material, never nothing.
		expect(swapWhenReady(tiles, next)).toBe(false);
		expect(tiles.every((t) => t.material === old)).toBe(true);
		expect(swapWhenReady(tiles, next)).toBe(false);
		expect(tiles.every((t) => t.material === old)).toBe(true);
		// Compiled: every tile takes it together.
		expect(swapWhenReady(tiles, next)).toBe(true);
		expect(tiles.every((t) => t.material === next)).toBe(true);
	});

	it('asks nothing once the meshes wear it', () => {
		const next = compiling(0);
		const tiles = [{ material: next as unknown }];
		expect(swapWhenReady(tiles, next)).toBe(true);
		expect(next.asked).toBe(0);
	});

	it('swaps back to a compiled material at once', () => {
		const city = { isReady: () => true };
		const holed = { isReady: () => true };
		const tiles = [{ material: holed as unknown }];
		expect(swapWhenReady(tiles, city)).toBe(true);
		expect(tiles[0]!.material).toBe(city);
	});
});
