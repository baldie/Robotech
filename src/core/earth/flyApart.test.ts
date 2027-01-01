// Two Invid making for one place to land never hold each other up in the air (#4346).
import { describe, expect, it } from 'vitest';
import {
	flying,
	longestUp,
	neverDown,
	oneOf,
	roofHunt,
	together,
	twoOf,
	type Kind
} from './flyApart.checks';
import { RINGS } from './land';
import { apart, townOf } from './scout.checks';
import { FLY, skyOf } from './scoutFly';

/** Roofs with room for one: `[seed, house, side]`. */
const SMALL: readonly (readonly [number, number, number])[] = [
	[5, 3, 3],
	[5, 66, 1],
	[1, 47, 1],
	[1, 57, 0]
];
/** A flight may run this much over while it gives way (ms). */
const OVER = 4000;
const SAND = { x: 0, z: RINGS.sand[1] + 50 };

describe('two Scouts after somebody on a small roof (#4346)', () => {
	it.each(SMALL)('never hang in the air over it (seed %i, house %i, side %i)', (seed, id, side) => {
		const town = townOf(seed);
		const { p, from } = roofHunt(town, id, side)!;
		const steps = together(twoOf(town, from), town, 45, p);
		expect(longestUp(steps), 'ms in the air').toBeLessThan(FLY.longestMs + OVER);
		// One of them got there.
		expect(steps.some((all) => all.some((s) => s.roof === id))).toBe(true);
	});

	it('nor do four of them', () => {
		const town = townOf(5);
		const { p, from } = roofHunt(town, 3, 3)!;
		const two = twoOf(town, from);
		const four = [0, 6].flatMap((back, k) =>
			two.map((s, i) => {
				const { x, z } = s.position;
				return {
					...oneOf('scout', town, town.ground.free({ x, z: z + back }), k * 2 + i + 1),
					heading: s.heading
				};
			})
		);
		const steps = together(four, town, 40, p);
		expect(longestUp(steps), 'ms in the air').toBeLessThan(FLY.longestMs + OVER);
	});

	it('pass each other on the way to different spots, with no long shoving match', () => {
		const town = townOf(5);
		const { p, from } = roofHunt(town, 58, 2)!;
		const steps = together(twoOf(town, from), town, 20, p);
		expect(longestUp(steps), 'ms in the air').toBeLessThan(FLY.longestMs);
	});

	it('go on after them once they come down off it', () => {
		const town = townOf(5);
		const { p, from } = roofHunt(town, 3, 3)!;
		const last = together(twoOf(town, from), town, 30, p).at(-1)!;
		const down = { ...town.ground.free({ x: from.position.x, z: from.position.z + 6 }), y: 0 };
		const knows = last.map((s) => ({
			...s,
			alert: { ...s.alert, state: 'spotted' as const, at: down, sees: true, unseenMs: 0 }
		}));
		const end = together(knows, town, 40, down).at(-1)!;
		for (const s of end) expect(apart(s.position, down), `Scout ${s.id}`).toBeLessThan(8);
	});

	it('is no trouble to one alone, there or over open ground', () => {
		const town = townOf(5);
		const { p, from } = roofHunt(town, 3, 3)!;
		expect(longestUp(together([from], town, 45, p))).toBeLessThan(FLY.longestMs);
		const one = oneOf('scout', town, SAND, 1);
		const y = one.position.y + 6;
		const over = together(
			[flying(one, { ...SAND, y }, { x: SAND.x, z: SAND.z + 10 })],
			town,
			8,
			null
		);
		expect(neverDown(over)).toEqual([]);
	});
});

describe('any two Invid that fly, put in the air for one spot (#4346)', () => {
	const town = townOf(5);
	const roof = skyOf(town.sim.layout, town.sim.world).roof(3)!;
	const { lot } = town.sim.layout.buildings[3]!;
	const mid = roof.free({ x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 });
	const pairs = (kinds: readonly Kind[]) =>
		kinds.flatMap((a, i) => kinds.slice(i).map((b) => [a, b] as const));

	it.each(pairs(['scout', 'trooper']))('a %s and a %s both come down off a small roof', (a, b) => {
		const y = roof.height(mid.x, mid.z) + 2.4;
		const two = [a, b].map((kind, i) =>
			flying(
				oneOf(kind, town, SAND, i + 1),
				{ x: mid.x + (i ? 3 : -3), y, z: mid.z },
				{ ...mid, roof: 3 }
			)
		);
		expect(neverDown(together(two, town, 15, null)), 'never came down').toEqual([]);
	});

	it.each(pairs(['scout', 'soldier', 'trooper']))(
		'a %s and a %s out of time over open ground both land',
		(a, b) => {
			const two = [a, b].map((kind, i) => {
				const s = oneOf(kind, town, SAND, i + 1);
				const p = { x: SAND.x + (i ? 3 : -3), y: s.position.y + 1.3, z: SAND.z };
				return flying(s, p, SAND, 60_000);
			});
			expect(neverDown(together(two, town, 10, null)), 'never came down').toEqual([]);
		}
	);

	it.each(['scout', 'soldier', 'trooper'] as const)(
		'a %s lands clear of an Enforcer that stands by where it was going',
		(kind) => {
			const big = oneOf('enforcer', town, SAND, 1);
			const s = oneOf(kind, town, SAND, 2);
			const to = { x: SAND.x + 5, z: SAND.z };
			const y = s.position.y + 1.3;
			const steps = together(
				[big, flying(s, { x: SAND.x + 9, y, z: SAND.z }, to)],
				town,
				10,
				null,
				[1]
			);
			expect(neverDown(steps), 'never came down').toEqual([]);
		}
	);
});
