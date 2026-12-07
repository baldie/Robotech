import { describe, expect, it } from 'vitest';
import {
	DEFAULT_HULL,
	HULLS,
	PAINT_MASKS,
	hullActive,
	hullForDevice,
	paintsOf,
	pickHull,
	toLinear
} from './looks';

describe('pickHull (?hull=, #144)', () => {
	it('reads each look, case and space tolerant', () => {
		expect(pickHull('?hull=off').id).toBe('off');
		expect(pickHull('?hull=A').id).toBe('a');
		expect(pickHull('?hull= c ').id).toBe('c');
	});

	it('falls back to the shipped guess', () => {
		for (const s of ['', '?hull=', '?hull=zz', '?hull=toString']) {
			expect(pickHull(s).id).toBe(DEFAULT_HULL);
		}
	});
});

describe('the looks', () => {
	it('off draws nothing, every candidate draws something', () => {
		expect(hullActive(HULLS.off)).toBe(false);
		for (const id of ['a', 'b', 'c'] as const) expect(hullActive(HULLS[id])).toBe(true);
	});

	it('nest their seams: each layer finer than the one above, seams narrower than plates', () => {
		for (const look of Object.values(HULLS)) {
			const layers = [look.sections, look.plates, look.fine].filter((l) => l !== null);
			for (let i = 1; i < layers.length; i++) {
				expect(layers[i]!.size[0]).toBeLessThan(layers[i - 1]!.size[0]);
			}
			for (const l of layers) expect(l.width).toBeLessThan(l.size[1] / 4);
		}
	});

	it('low power drops the fine plating and the grime, keeps the rest', () => {
		const cheap = hullForDevice(HULLS.c, true);
		expect(cheap.fine).toBeNull();
		expect(cheap.grime).toBe(0);
		expect(cheap.plates).toBe(HULLS.c.plates);
		expect(hullForDevice(HULLS.c, false)).toBe(HULLS.c);
	});
});

describe('paint', () => {
	it('snaps only the flat masks, never the painted greens and greys', () => {
		for (const m of ['1017', '1019', '1020', '1014', 'toString']) expect(paintsOf(m)).toBeNull();
		expect(paintsOf('1011')).toEqual(['navy', 'grey', 'red']);
	});

	it('gives the accents only to the masks that carry them', () => {
		expect(paintsOf('1007')).toEqual(['navy', 'grey', 'red', 'cyan']);
		expect(paintsOf('1016')).toEqual(['navy', 'grey', 'red', 'slate']);
		const accented = Object.keys(PAINT_MASKS).filter((m) => paintsOf(m)!.length > 3);
		expect(accented.sort()).toEqual(['1007', '1008', '1016']);
	});

	it('converts sRGB to linear', () => {
		expect(toLinear(0)).toBe(0);
		expect(toLinear(255)).toBeCloseTo(1);
		expect(toLinear(188)).toBeCloseTo(0.5029, 3);
	});
});
