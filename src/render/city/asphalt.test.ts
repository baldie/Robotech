import { describe, expect, it } from 'vitest';
import { ASPHALT_COARSE, ASPHALT_FINE, ASPHALT_SIZE, asphaltTexels } from './asphalt';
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

	it('stays subtle: most of the wear within a few percent, the seams the only dark lines', () => {
		const wear = channel(1);
		const flat = wear.filter((v) => Math.abs(v - 127.5) < 0.12 * 255).length;
		expect(flat / wear.length).toBeGreaterThan(0.9);
		const seams = wear.filter((v) => v < 127.5 - 0.18 * 255).length;
		expect(seams).toBeGreaterThan(ASPHALT_SIZE);
		expect(seams / wear.length).toBeLessThan(0.05);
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

	it('is read from world x/z at two scales that never line up', () => {
		expect(ASPHALT_COARSE % ASPHALT_FINE).not.toBe(0);
		expect(CITY_FRAGMENT).toContain('uniform sampler2D asphalt;');
		expect(CITY_FRAGMENT).toMatch(/texture2D\(asphalt, vPos\.xz \/ 6\.0\)/);
		expect(CITY_FRAGMENT).toMatch(/texture2D\(asphalt, vPos\.xz \/ 29\.0/);
	});
});
