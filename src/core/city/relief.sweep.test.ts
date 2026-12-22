import { describe, expect, it } from 'vitest';
import { LINE, worstFrame } from '../../../tools/assets/budgetSweep';
import { acCity } from './acUnits.checks';
import { GATHER_SLACK, trianglesFrom } from './budget';
import {
	ALL_DRESSES_SEEN,
	ALL_SHOPS,
	coverage,
	expectRelief,
	expectShopsMatchSigns,
	expectVariety,
	reliefCity,
	reliefFrame,
	RELIEF_CAP,
	worstRelief
} from './relief.checks';

// The exhaustive case behind relief.test.ts (#1051, #472): every piece of every
// seed's city against every building's street doors, and across the sweep
// every dress, every shopfront and every kind of low-rise wall wears some.
// Not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('the facade relief on every city (#1051)', () => {
	const seen = {
		walls: new Set<string>(),
		kinds: new Set<string>(),
		dresses: new Set<string>(),
		shops: new Set<string>()
	};
	for (let seed = 0; seed < 12; seed++)
		it(`seed ${seed}`, () => {
			const city = reliefCity(seed);
			expectRelief(city, 'all');
			expectVariety(city);
			expectShopsMatchSigns(city);
			coverage(city, seen);
		}, 300_000);
	it('wears every dress, every shopfront, and every kind of low-rise wall, somewhere in the sweep', () => {
		for (const d of ALL_DRESSES_SEEN) expect(seen.dresses.has(d), d).toBe(true);
		for (const s of ALL_SHOPS) expect(seen.shops.has(s), s).toBe(true);
		const walls = [...seen.walls];
		for (const facade of ['grid', 'ribbon', 'banded', 'panel'])
			expect(
				walls.some((w) => w.includes(`/${facade}`)),
				facade
			).toBe(true);
		expect(
			walls.some((w) => w.includes('/shops')),
			'with shops'
		).toBe(true);
		expect(
			walls.some((w) => !w.includes('/shops')),
			'without shops'
		).toBe(true);
		expect(
			walls.some((w) => w.includes('/lobby')),
			'with a tall lobby'
		).toBe(true);
		expect(
			walls.some((w) => w.startsWith('wedge/')),
			'on a gabled part'
		).toBe(true);
		expect(
			walls.some((w) => w.startsWith('chamfer/')),
			'a chamfered part'
		).toBe(true);
	});
	it('stays inside its own caps, and the frame under the lines, on the heaviest seeds, both tiers', () => {
		for (const seed of [29, 27, 11, 3])
			for (const lowPower of [false, true]) {
				const { pieces } = reliefCity(seed);
				const cap = lowPower ? RELIEF_CAP.lowPower : RELIEF_CAP.desktop;
				const worst = worstRelief(pieces, lowPower);
				const at = `seed ${seed} ${lowPower ? 'low power' : 'desktop'} at ${worst.at.join(', ')}`;
				expect(worst.triangles, at).toBeLessThanOrEqual(cap.triangles);
				expect(worst.items, at).toBeLessThanOrEqual(cap.items);
				// The whole frame there, and at the kits' pinned worst eyes (tools/assets/kit.test.ts):
				// shell, kits, evacuation signs, the air conditioners and the relief, under the line.
				const ac = acCity(seed);
				const units = (lowPower ? ac.lowPower : ac.desktop).map((u) => u.placement);
				const eyes: [number, number][] = [
					worst.at,
					...(lowPower
						? [[-480, 380] as [number, number]]
						: [[240, 80] as [number, number], [-540, 140] as [number, number]])
				];
				for (const eye of eyes) {
					const e: [number, number, number] = [eye[0], 2, eye[1]];
					const frame =
						worstFrame(seed, lowPower, [eye], 60, true).triangles +
						trianglesFrom(units, e, lowPower, GATHER_SLACK) +
						reliefFrame(pieces, e, lowPower).triangles;
					expect(frame, `seed ${seed} at ${eye.join(', ')}`).toBeLessThan(
						lowPower ? LINE.lowPower : LINE.desktop
					);
				}
			}
	}, 600_000);
});
