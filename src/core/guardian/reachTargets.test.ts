/**
 * What a Battloid can reach in for (#701): a building's protoculture through
 * the facade nearest it, on the floors it can reach; what lies on rubble; not
 * what is collected, nor a fallen building's. One seeded city, a sample.
 */
import { describe, expect, it } from 'vitest';
import { interiorFor } from '../city/interior';
import { cityLayout } from '../city/layout';
import {
	PICKUP_HOVER,
	PICKUP_KINDS,
	pickupFloors,
	protocultureCounts,
	type Pickup
} from '../city/protoculture';
import { defaultReachTuning, REACH_AT } from './reach';
import { createReachFinder, nearestOnOutline, type ReachSource } from './reachTargets';

const layout = cityLayout(5);
/** Every doll still to take (#2425: the run's word). */
const all = () => true;
const source = (over: Partial<ReachSource> = {}): ReachSource => ({
	placed: () => null,
	...over
});

/** A building holding protoculture on the ground floor, and a spot out in the street before it. */
function holder() {
	for (const id of protocultureCounts(layout).keys()) {
		const inside = interiorFor(layout, id);
		const floors = pickupFloors(layout, inside);
		if (!floors.includes(0)) continue;
		const outline = inside.floors[0]!.outline;
		// Off the middle of its first wall, 6 m out.
		const [a, b] = [outline[0]!, outline[1]!];
		const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
		const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
		const cz = outline.reduce((s, p) => s + p[1], 0) / outline.length;
		const ox = mid[0] - cx,
			oz = mid[1] - cz;
		const l = Math.hypot(ox, oz);
		const from = {
			x: mid[0] + (ox / l) * 6,
			y: inside.floors[0]!.y + 11,
			z: mid[1] + (oz / l) * 6
		};
		return { id, inside, floors, from, mid };
	}
	throw new Error('no building with ground-floor protoculture');
}

describe('reach targets (#701)', () => {
	const h = holder();

	it('a building’s protoculture: the hand goes in at its facade nearest the machine', () => {
		const find = createReachFinder(layout, () => source());
		const got = find(h.from, defaultReachTuning.arm, all).filter((t) => t.building === h.id);
		const ground = got.find((t) => t.id === `${h.id}.0`);
		expect(ground).toBeDefined();
		expect(ground!.kind).toBe('protoculture');
		expect(ground!.hand.y).toBeCloseTo(h.inside.floors[0]!.y + REACH_AT.head, 5);
		// In past the facade: a little further from the machine than the wall is.
		const wall = nearestOnOutline(h.inside.floors[0]!.outline, h.from.x, h.from.z)!;
		const toWall = Math.hypot(wall[0] - h.from.x, wall[1] - h.from.z);
		const toHand = Math.hypot(ground!.hand.x - h.from.x, ground!.hand.z - h.from.z);
		if (ground!.through === 'window') expect(toHand).toBeCloseTo(toWall + REACH_AT.inset, 3);
		else expect(toHand).toBeLessThan(toWall + REACH_AT.door + REACH_AT.inset + 0.01);
		// Every guessed floor is listed, at its own height.
		expect(got.map((t) => t.id).sort()).toEqual(h.floors.map((f) => `${h.id}.${f}`).sort());
	});

	it('its own floors once placed, and not what is collected', () => {
		const placed: Pickup[] = [
			{ id: `${h.id}.0`, kind: 'crystal', building: h.id, floor: 0, x: 0, y: 0, z: 0 }
		];
		const find = createReachFinder(layout, () =>
			source({ placed: (id) => (id === h.id ? placed : null) })
		);
		expect(
			find(h.from, defaultReachTuning.arm, all)
				.filter((t) => t.building === h.id)
				.map((t) => t.id)
		).toEqual([`${h.id}.0`]);
		// Taken, by the run's word (#2425): not offered.
		const open = (p: { id: string }) => p.id !== `${h.id}.0`;
		expect(find(h.from, defaultReachTuning.arm, open).filter((t) => t.building === h.id)).toEqual(
			[]
		);
	});

	it('not a fallen building; nothing far off; nothing without protoculture', () => {
		const fallen = createReachFinder(
			layout,
			() => source(),
			(id) => id === h.id
		);
		expect(fallen(h.from, defaultReachTuning.arm, all).filter((t) => t.building === h.id)).toEqual(
			[]
		);
		const find = createReachFinder(layout, () => source());
		const far = { x: h.from.x + 5000, y: h.from.y, z: h.from.z };
		expect(find(far, defaultReachTuning.arm, all)).toEqual([]);
		expect(createReachFinder(layout, () => null)(h.from, defaultReachTuning.arm, all)).toEqual([]);
	});

	it('protoculture out on the run’s rubble (#2425), within the arm: the hand goes to the doll on the pile (#2272)', () => {
		const loose: Pickup = { id: '9.2', kind: 'crystal', building: 9, floor: 2, x: 3, y: 4, z: 5 };
		const find = createReachFinder(layout, () => source());
		const rubble = (from: { x: number; y: number; z: number }) =>
			find(from, 10, all, [{ ...loose, id: '9.1', x: 60 }, loose]).filter(
				(t) => t.through === 'rubble'
			);
		expect(rubble({ x: 30, y: 0, z: 5 })).toEqual([]);
		expect(rubble({ x: 8, y: 0, z: 5 })).toEqual([
			{
				id: '9.2',
				kind: 'protoculture',
				through: 'rubble',
				hand: { x: 3, y: 4 + PICKUP_HOVER + PICKUP_KINDS.crystal.height / 2, z: 5 },
				building: 9
			}
		]);
	});

	it('the nearest point of an outline', () => {
		const square = [
			[0, 0],
			[10, 0],
			[10, 10],
			[0, 10]
		] as [number, number][];
		expect(nearestOnOutline(square, 5, -4)).toEqual([5, 0]);
		expect(nearestOnOutline(square, 14, 3)).toEqual([10, 3]);
		expect(nearestOnOutline(square, -3, -3)).toEqual([0, 0]);
	});
});
