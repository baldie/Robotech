// Car colours (#358): the tint is seeded, the mix is a street's, and only the
// body paint of the baked kits is ever tinted.
import { describe, expect, it } from 'vitest';
import {
	PAINTS,
	carTint,
	carVertexTags,
	isCarItem,
	isPaintedItem,
	paintIndex,
	paintTags
} from './carPaint';
import { KIT_IDS, type ItemRef } from './kits';
import { TINTED_SLOTS } from './slots';

const spots = Array.from({ length: 600 }, (_, i) => ({
	x: ((i * 37) % 211) - 100 + (i % 7) * 0.31,
	y: i % 5 === 0 ? 12 : 0,
	z: ((i * 59) % 197) - 90 + (i % 3) * 0.17
}));

describe('carTint', () => {
	it('is the same for the same car, every time', () => {
		const offenders = spots.filter((s) => carTint(s).join() !== carTint({ ...s }).join());
		expect(offenders).toEqual([]);
	});

	it('gives every channel a displayable value, lifted off pure black and white', () => {
		const offenders = spots.filter((s) =>
			carTint(s).some((v) => !(v > 0.05 && v < 1) || Number.isNaN(v))
		);
		expect(offenders).toEqual([]);
	});

	it('covers a street’s mix: every paint appears, whites, silvers and greys lead', () => {
		const seen = new Map<string, number>();
		for (const s of spots) {
			const name = PAINTS[paintIndex(s)]!.name;
			seen.set(name, (seen.get(name) ?? 0) + 1);
		}
		const missing = PAINTS.filter((p) => !seen.has(p.name)).map((p) => p.name);
		expect(missing).toEqual([]);
		const neutral = ['white', 'silver', 'grey'].reduce((n, k) => n + (seen.get(k) ?? 0), 0);
		expect(neutral / spots.length).toBeGreaterThan(0.45);
		expect(neutral / spots.length).toBeLessThan(0.65);
		// Several hues: reds, blues, greens, yellows, browns all stand.
		const hues = new Set(spots.map((s) => PAINTS[paintIndex(s)]!.name));
		expect(hues.size).toBe(PAINTS.length);
	});
});

describe('carVertexTags', () => {
	it('tags body paint 1, a lamp -1 (#807) and the rest 0', () => {
		// The SUV is tagged by vertex colour: body green, a front lamp, a tyre.
		const colours = [0.66, 0.98, 0.16, 1, 0.91, 0.88, 0.16, 1, 0.1, 0.1, 0.1, 1];
		expect([...carVertexTags('suv/suv', null, colours)]).toEqual([1, -1, 0]);
		// The boxy car by palette cell (8 x 8): body (1, 7), a lamp (4, 5), glass (2, 6).
		const uvs = [1.5 / 8, 7.5 / 8, 4.5 / 8, 5.5 / 8, 2.5 / 8, 6.5 / 8];
		expect([...carVertexTags('car2/boxy', uvs, null)]).toEqual([1, -1, 0]);
		// A far hull has no lamps of its own.
		expect([...carVertexTags('suv/suv.far', null, colours)]).toEqual([1, 0, 0]);
	});
});

describe('paintTags (#1043)', () => {
	const uvs = [1.5 / 8, 7.5 / 8, 4.5 / 8, 5.5 / 8, 2.5 / 8, 6.5 / 8];
	const colours = [0.66, 0.98, 0.16, 1, 0.91, 0.88, 0.16, 1, 0.1, 0.1, 0.1, 1];
	it('gives a car exactly its carVertexTags, whatever slots it carries', () => {
		for (const item of ['car2/boxy', 'suv/suv', 'suv/suv.far'] as ItemRef[]) {
			const want = [...carVertexTags(item, uvs, colours)];
			expect([...paintTags(item, uvs, colours, null, 3)!]).toEqual(want);
			expect([...paintTags(item, uvs, colours, [4, 0, 4, 0, 4, 0], 3)!]).toEqual(want);
		}
	});

	it('tints nothing of any kit that names no tinted slot: every kit today but the cars and the relief', () => {
		for (const kit of KIT_IDS) {
			const item = `${kit}/x` as ItemRef;
			if (isCarItem(item) || kit === 'relief') continue;
			expect(TINTED_SLOTS[kit], kit).toBeUndefined();
			expect(isPaintedItem(item), kit).toBe(false);
			expect(paintTags(item, uvs, colours, [1, 0, 2, 0, 3, 0], 3), kit).toBeNull();
		}
	});

	it("tints the facade relief's trim, and only its trim (#1051)", () => {
		// Slot codes: 1 wall, 2 trim, 3 glass (core/city/slots SLOTS).
		expect(TINTED_SLOTS.relief).toEqual(['trim']);
		expect(isPaintedItem('relief/balcony')).toBe(true);
		expect([...paintTags('relief/balcony', uvs, colours, [1, 0, 2, 0, 3, 0], 3)!]).toEqual([
			0, 1, 0
		]);
	});
});
