import { describe, expect, it } from 'vitest';
import { GATHER_SLACK, trianglesFrom } from './budget';
import { LINE, worstFrame } from '../../../tools/assets/budgetSweep';
import {
	acCity,
	expectFalls,
	expectHung,
	expectShortAndSquare,
	kindOf,
	kindsThatHold
} from './acUnits.checks';

// The exhaustive case behind acUnits.test.ts (#1060, #472): every unit of
// every seed's city on both tiers, one building of every kind badly hurt in
// each, and across the sweep every kind of building that can hold units holds
// some. Not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('the air conditioners on every city (#1060)', () => {
	const can = new Set<string>();
	const have = new Set<string>();
	for (let seed = 0; seed < 12; seed++)
		it(`seed ${seed}`, () => {
			const city = acCity(seed);
			for (const k of kindsThatHold(city.layout)) can.add(k);
			for (const u of city.desktop) have.add(kindOf(city.layout, u));
			expectHung(city, city.desktop, false);
			expectHung(city, city.lowPower, true);
			expectShortAndSquare(city, city.desktop);
			expectShortAndSquare(city, city.lowPower);
			expectFalls(city);
		}, 180_000);
	it('hang on every kind of building that can hold them, somewhere in the sweep', () => {
		for (const kind of can) expect(have.has(kind), kind).toBe(true);
	});
	it('keep the worst frames under the lines (#318), on both tiers', () => {
		// The pinned worst eyes of tools/assets/kit.test.ts, with the units in reach added.
		const cases = [
			{ seed: 29, lowPower: false, eyes: [[240, 80] as const, [-540, 140] as const] },
			{ seed: 11, lowPower: true, eyes: [[-480, 380] as const] }
		];
		for (const { seed, lowPower, eyes } of cases) {
			const other = acCity(seed);
			const units = (lowPower ? other.lowPower : other.desktop).map((u) => u.placement);
			for (const eye of eyes) {
				const frame = worstFrame(seed, lowPower, [eye], 60, true);
				const ac = trianglesFrom(units, [eye[0], 2, eye[1]], lowPower, GATHER_SLACK);
				expect(frame.triangles + ac, `seed ${seed} at ${eye}`).toBeLessThan(
					lowPower ? LINE.lowPower : LINE.desktop
				);
			}
		}
	}, 300_000);
});
