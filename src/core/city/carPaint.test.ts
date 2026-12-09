// Car colours (#358): the tint is seeded, the mix is a street's, and only the
// body paint of the baked kits is ever tinted.
import { describe, expect, it } from 'vitest';
import { PAINTS, carTint, paintIndex } from './carPaint';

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
