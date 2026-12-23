/**
 * The window doll reach-in's hand goes to the doll (#2272). David: "the
 * Battloid's hand reaches too high and misses the doll": the fingers near the
 * top of the broken window, the doll down by the sill. The hand's target must
 * be the doll itself, for every window and doll placement a run can produce,
 * and still be offered to, and reached by, a Battloid stood in the street
 * outside it.
 */
import { describe, expect, it } from 'vitest';
import { macrossCity, groundAt } from '../city/levels';
import { PICKUP_HOVER, PICKUP_KINDS } from '../city/protoculture';
import { windowDolls } from '../city/windowDolls';
import { createMode, defaultBattloidTuning, tapForm, type ModeState } from './guardian';
import { defaultReachTuning, reachesLow, reachOffer } from './reach';
import { createReachFinder, windowTarget } from './reachTargets';
import type { Pickup } from '../city/protoculture';

const battloid = (): ModeState => ({
	...tapForm(createMode()),
	form: 'battloid',
	progress: 1,
	stand: 1,
	grounded: true
});

/** Every check on the cities of `seeds`. */
export function reachDollChecks(seeds: readonly number[]) {
	const placed = seeds.flatMap((seed) => {
		const layout = macrossCity(seed);
		return windowDolls(layout).map((d) => ({ seed, layout, d }));
	});

	describe('the window doll reach-in aims at the doll (#2272)', () => {
		it('places dolls to check', () => {
			expect(placed.length).toBeGreaterThanOrEqual(seeds.length);
		});

		it('the hand’s target is inside the doll: over it on plan, and between its foot and its head', () => {
			const tall = PICKUP_KINDS.crystal.height;
			for (const { seed, d } of placed) {
				const { hand } = windowTarget(d);
				const where = `city ${seed}, doll ${d.id}, pane ${d.window.pane}`;
				expect(Math.hypot(hand.x - d.x, hand.z - d.z), where).toBeLessThan(0.15);
				expect(hand.y, where).toBeGreaterThan(d.y + PICKUP_HOVER);
				expect(hand.y, where).toBeLessThan(d.y + PICKUP_HOVER + tall);
			}
		});

		it('a Battloid in the street 7 to 8 m off the glass is offered it, and its arm and lean reach it', () => {
			const t = defaultReachTuning;
			for (const { seed, layout, d } of placed) {
				const w = d.window;
				const finder = createReachFinder(layout, () => ({
					placed: () => null,
					windows: () => [d]
				}));
				for (const off of [7, 8]) {
					const where = `city ${seed}, doll ${d.id}, ${off} m out`;
					const x = w.x + w.out[0] * off,
						z = w.z + w.out[1] * off;
					const soles = groundAt(layout, x, z);
					const at = { x, y: soles + defaultBattloidTuning.footHeight, z };
					const nose = { x: -w.out[0], y: 0, z: -w.out[1] };
					const offer = reachOffer(
						battloid(),
						at,
						soles,
						nose,
						finder(at, t.arm, () => true),
						t
					);
					expect(offer?.id, where).toBe(d.id);
					// What the arm (reach's shoulder and length) and the lean carry the fist to, level.
					const { hand } = offer!;
					const low = reachesLow(hand.y, soles, t);
					const drop = soles + (low ? t.shoulder.kneel : t.shoulder.stand) - hand.y;
					const out = t.shoulder.ahead + Math.sqrt(Math.max(0, t.armLength ** 2 - drop ** 2));
					expect(Math.abs(drop), where).toBeLessThan(t.armLength);
					const ahead = (hand.x - x) * nose.x + (hand.z - z) * nose.z;
					expect(ahead, where).toBeLessThanOrEqual(out + t.lean);
				}
			}
		});

		it('a doll on the run’s rubble (#531, #2425): the hand goes to the doll too, not under its foot', () => {
			const p: Pickup = { id: '7.1', kind: 'crystal', building: 7, floor: 1, x: 10, y: 2, z: -4 };
			const layout = placed[0]!.layout;
			const find = createReachFinder(layout, () => ({
				placed: () => []
			}));
			const t = find({ x: 10, y: 12, z: 0 }, defaultReachTuning.arm, () => true, [p]).find(
				(r) => r.id === p.id
			);
			expect(t?.through).toBe('rubble');
			expect(Math.hypot(t!.hand.x - p.x, t!.hand.z - p.z)).toBeLessThan(0.15);
			expect(t!.hand.y).toBeGreaterThan(p.y + PICKUP_HOVER);
			expect(t!.hand.y).toBeLessThan(p.y + PICKUP_HOVER + PICKUP_KINDS.crystal.height);
		});
	});
}
