import { describe, expect, it } from 'vitest';
import { ASPHALT_BROAD, ASPHALT_FINE, ASPHALT_SIZE, ASPHALT_WEAR, asphaltTexels } from './asphalt';
import { CITY_FRAGMENT } from './shader';

describe('the road’s asphalt (#331)', () => {
	const texels = asphaltTexels();
	const channel = (c: number) => {
		const out: number[] = [];
		for (let i = c; i < texels.length; i += 4) out.push(texels[i]!);
		return out;
	};
	const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

	it('is a small power-of-two square, the same every time', () => {
		expect(texels).toHaveLength(ASPHALT_SIZE * ASPHALT_SIZE * 4);
		expect(ASPHALT_SIZE & (ASPHALT_SIZE - 1)).toBe(0);
		expect(asphaltTexels()).toEqual(texels);
	});

	it('averages to the flat grey, so far off it settles to the road it was', () => {
		// The shader reads 0.5 as no change; the mips average toward the mean.
		expect(Math.abs(mean(channel(0)) - 127.5)).toBeLessThan(6);
		expect(Math.abs(mean(channel(1)) - 127.5)).toBeLessThan(10);
	});

	it('stays subtle: the wear and the drift within a few percent nearly everywhere', () => {
		for (const c of [1, 2]) {
			const v = channel(c);
			const flat = v.filter((t) => Math.abs(t - 127.5) < 0.12 * 255).length;
			expect(flat / v.length, `channel ${c}`).toBeGreaterThan(0.95);
		}
	});

	it('is plain asphalt, no squares: no straight dark run along a row or a column (David, #331)', () => {
		const wear = channel(1);
		const dark = (x: number, y: number) => wear[y * ASPHALT_SIZE + x]! < 127.5 - 0.08 * 255;
		let longest = 0;
		for (let a = 0; a < ASPHALT_SIZE; a++) {
			let row = 0,
				col = 0;
			for (let b = 0; b < ASPHALT_SIZE; b++) {
				row = dark(b, a) ? row + 1 : 0;
				col = dark(a, b) ? col + 1 : 0;
				longest = Math.max(longest, row, col);
			}
		}
		// A soft stain may be a few texels across; a joint or a patch's edge runs far longer.
		expect(longest).toBeLessThan(24);
	});

	it('tiles: across the wrap the grain steps no more than it does inside', () => {
		const grain = channel(0);
		const at = (x: number, y: number) => grain[y * ASPHALT_SIZE + x]!;
		let wrap = 0,
			inside = 0;
		for (let y = 0; y < ASPHALT_SIZE; y++) {
			wrap += Math.abs(at(ASPHALT_SIZE - 1, y) - at(0, y));
			inside += Math.abs(at(ASPHALT_SIZE / 2 - 1, y) - at(ASPHALT_SIZE / 2, y));
		}
		expect(wrap).toBeLessThan(inside * 1.5);
	});

	it('is read from world x/z at three scales that never line up', () => {
		expect(ASPHALT_WEAR % ASPHALT_FINE).not.toBe(0);
		expect(ASPHALT_BROAD % ASPHALT_WEAR).not.toBe(0);
		expect(ASPHALT_BROAD).toBeGreaterThan(150);
		expect(CITY_FRAGMENT).toContain('uniform sampler2D asphalt;');
		expect(CITY_FRAGMENT).toMatch(/texture2D\(asphalt, vPos\.xz \/ 6\.0\)/);
		expect(CITY_FRAGMENT).toMatch(/texture2D\(asphalt, vPos\.xz \/ 53\.0/);
		expect(CITY_FRAGMENT).toMatch(/texture2D\(asphalt, vPos\.xz \/ 197\.0/);
	});
});
