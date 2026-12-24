import { describe, expect, it } from 'vitest';
import { gearRules } from '../city/pick';
import { SDF1_SCALE } from '../sdf1';
import { PROMETHEUS_DECK } from '../intro/launch';
import { floorBelow } from './floor';
import { nearBoxes } from './near';
import { cutSpan, hullProxies } from './sdf1b';

describe('which SDF-1 the run collides with (#282)', () => {
	it('is one hull, built once, sealed and open the same but round the breach', () => {
		const { sealed, open } = hullProxies();
		expect(hullProxies().sealed).toBe(sealed);
		const kept = new Set(open);
		const cut = sealed.filter((b) => !kept.has(b));
		expect(cut.length).toBeGreaterThan(1);
		expect(cut.length).toBeLessThan(sealed.length / 50);
	});

	it('lands the landing gear on the hull shown', () => {
		const open = gearRules('', null)!.ground.open;
		hullProxies().open.forEach((b, i) => expect(open[i]).toBe(b));
	});

	it('has nothing ahead of the bow and none over the runway', () => {
		const bow = Math.max(...hullProxies().sealed.map((b) => b.center.x + b.half.x));
		// A plate is a metre thick, half of it either side of the drawn face.
		expect(Math.abs(bow - PROMETHEUS_DECK.bowX)).toBeLessThan(0.55);
		// The deck's own box tops out at the deck: the craft rides on it as on today's.
		const over = hullProxies().sealed.filter(
			(b) =>
				b.center.x + b.half.x > PROMETHEUS_DECK.bowX - 70 * SDF1_SCALE &&
				Math.abs(b.center.z - PROMETHEUS_DECK.z) < b.half.z &&
				b.center.y + b.half.y > PROMETHEUS_DECK.top + SDF1_SCALE
		);
		expect(over).toEqual([]);
	});
});

describe('the hull’s plates (#2878)', () => {
	it('have no seam to fall through: a floor everywhere along the deck the launch runs on', () => {
		const { sealed } = hullProxies();
		const D = PROMETHEUS_DECK;
		const near = nearBoxes(sealed);
		for (let x = D.islandX + 30; x < D.deckEndX - 5; x += 2.5)
			for (const z of [D.z - 12, D.z, D.z + 12.5]) {
				const p = { x, y: D.top + 20, z };
				const floor = floorBelow(near(p, { ...p, y: D.top - 5 }, 0, 0), p.x, p.y, p.z);
				expect(Math.abs(floor - D.top)).toBeLessThan(1);
			}
	});
});

describe('cutting the breach notch from a box (#589)', () => {
	it('leaves a box it misses whole', () => {
		expect(cutSpan([0, 10, 0, 10, 0, 10], [20, 30, 0, 10, 0, 10])).toEqual([[0, 10, 0, 10, 0, 10]]);
	});

	it('splits a box around a hole in its face into pieces that fill the rest exactly', () => {
		const pieces = cutSpan([0, 10, 0, 10, 0, 10], [4, 6, 4, 6, 8, Infinity]);
		const volume = (s: readonly number[]) => (s[1]! - s[0]!) * (s[3]! - s[2]!) * (s[5]! - s[4]!);
		expect(pieces.reduce((sum, p) => sum + volume(p), 0)).toBeCloseTo(1000 - 2 * 2 * 2, 9);
		// None reaches into the hole.
		for (const p of pieces) {
			const inside = p[0]! < 6 && p[1]! > 4 && p[2]! < 6 && p[3]! > 4 && p[5]! > 8;
			expect(inside).toBe(false);
		}
	});
});
