import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/simCity';
import { buildCity } from './build';
import { OLD_ROAD_SIZE, oldPaved, oldRoadTexels, oldStreets } from './oldRoad';
import { cityFragment } from './shader';

/** The source as the compiler sees it with none of `names` defined. */
function without(source: string, name: string): string {
	const out: string[] = [];
	let skip = 0;
	for (const line of source.split('\n')) {
		if (skip) {
			if (/^\s*#if/.test(line)) skip++;
			else if (/^\s*#endif/.test(line)) skip--;
		} else if (line.trim() === `#ifdef ${name}`) skip = 1;
		else out.push(line);
	}
	return out.join('\n');
}

describe('an old road (#2893)', () => {
	const texels = oldRoadTexels();
	const at = (x: number, y: number, c: number) => texels[(y * OLD_ROAD_SIZE + x) * 4 + c]!;

	it('is a power of two square, the same every time', () => {
		expect(texels).toHaveLength(OLD_ROAD_SIZE ** 2 * 4);
		expect(OLD_ROAD_SIZE & (OLD_ROAD_SIZE - 1)).toBe(0);
		expect(oldRoadTexels()).toEqual(texels);
	});

	it('is cracked and patched in places, not all over', () => {
		for (const c of [0, 1]) {
			let n = 0;
			for (let i = c; i < texels.length; i += 4) if (texels[i]! > 100) n++;
			const share = n / OLD_ROAD_SIZE ** 2;
			expect(share).toBeGreaterThan(0.02);
			expect(share).toBeLessThan(0.3);
		}
	});

	it('has no straight edge: no patch or crack runs along a row or a column (David, #331)', () => {
		for (const c of [0, 1]) {
			let longest = 0;
			for (let a = 1; a < OLD_ROAD_SIZE; a++)
				for (const down of [false, true]) {
					let run = 0;
					for (let b = 0; b < OLD_ROAD_SIZE; b++) {
						// An edge: this texel in, the one beside it out.
						const here = down ? at(a, b, c) : at(b, a, c),
							by = down ? at(a - 1, b, c) : at(b, a - 1, c);
						run = here > 100 !== by > 100 ? run + 1 : 0;
						longest = Math.max(longest, run);
					}
				}
			// Under a metre and a half.
			expect(longest, `channel ${c}`).toBeLessThan(30);
		}
	});

	it("is compiled only where a place asks for it: nothing of it in the city's shader", () => {
		for (const mode of ['off', 'contact', 'full'] as const) {
			const source = cityFragment(mode);
			expect(source).toContain('oldStreets');
			expect(without(source, 'OLD_ROAD')).not.toMatch(/old(Streets|Road|Sand|Px)|\bold\b\./);
		}
	});

	it('tells the shader each street: its line, its half width by its axis, its ends', () => {
		const sample = {
			streets: [
				{ axis: 'x', at: 3, width: 8, median: 0, from: -10, to: 20 },
				{ axis: 'z', at: 5, width: 6, median: 0, from: -7, to: 9, paved: [-4, 6] as const },
				{ axis: 'x', at: 12, width: 6, median: 0, from: -15, to: 15, paved: null }
			]
		} as const;
		expect(oldStreets(sample)).toEqual([3, 4, -10, 20, 5, -3, -7, 9, 12, 3, -15, 15]);
		expect(oldPaved(sample)).toEqual([-10, 20, -4, 6, 1, -1]);
	});

	it('lays no paint over it', () => {
		const paint = (search: string) =>
			buildCity(cityLayout(search, 5), { lowPower: true }).markings.triangleCount;
		expect(paint('?biome=earth')).toBe(0);
		expect(paint('?biome=city')).toBeGreaterThan(0);
	});
});
