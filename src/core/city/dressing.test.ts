import { describe, expect, it } from 'vitest';
import { dressCity, MODELLED_KINDS, shellLayout } from './dressing';
import { furnishInterior } from './furnish';
import { createInteriors } from './interior';
import { ITEM_SIZES } from './kits';
import { groundAt, levelsOf, macrossCity } from './levels';
import { carPose, inLane, trafficLanes } from './traffic';

const flat = macrossCity(5, { levels: false });
const raised = macrossCity(5, { levels: true });

describe('dressCity (#318)', () => {
	it('places only items the kits have, and is the same city every time', () => {
		const a = dressCity(flat, { lowPower: false });
		for (const p of a) expect(ITEM_SIZES[p.item], p.item).toBeDefined();
		expect(dressCity(flat, { lowPower: false })).toEqual(a);
	});

	it('stands in for every modelled prop the shell drops, but the cars in a driving lane', () => {
		const placed = dressCity(flat, { lowPower: false });
		const covered = new Set(placed.map((p) => p.prop));
		const lanes = trafficLanes(flat);
		flat.props.forEach((p, i) => {
			if (!MODELLED_KINDS.has(p.kind)) return;
			if (['car', 'sedan', 'van'].includes(p.kind) && lanes.some((l) => inLane(l, p.x, p.z)))
				return;
			if (p.kind === 'crate' || p.kind === 'canister') return;
			expect(covered.has(i), `${p.kind} ${i}`).toBe(true);
		});
		expect(shellLayout(flat).props.some((p) => MODELLED_KINDS.has(p.kind))).toBe(false);
	});

	it('stands what it adds on the ground under it, terraces and decks included', () => {
		const placed = dressCity(raised, { lowPower: false });
		const added = placed.filter((p) => p.prop === -1 && !p.item.startsWith('boxes/'));
		expect(added.length).toBeGreaterThan(50);
		expect(added.some((p) => p.y > 0)).toBe(true);
		for (const p of added) expect(p.y, p.item).toBe(groundAt(raised, p.x, p.z));
	});

	it('keeps everything off the ramps and the tram pylons', () => {
		// One expect over the offenders: an expect per prop and pylon costs seconds.
		const dressed = dressCity(raised, { lowPower: false });
		const { ramps, tram } = levelsOf(raised);
		const offenders: string[] = [];
		for (const p of dressed) {
			const onRamp = ramps.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1);
			const inPylon = !!tram && tram.pylons.some((x) => Math.hypot(p.x - x, p.z - tram.z) <= 1.5);
			if ((onRamp || inPylon) && p.y <= groundAt(raised, p.x, p.z) + 1.5)
				offenders.push(`${p.item} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
		}
		expect(offenders).toEqual([]);
	});

	it('draws less on low power', () => {
		expect(dressCity(flat, { lowPower: true }).length).toBeLessThan(
			0.8 * dressCity(flat, { lowPower: false }).length
		);
	});
});

describe('traffic', () => {
	it('drives each car along its lane and round again', () => {
		const lane = trafficLanes(flat)[0]!;
		const car = lane.cars[0]!;
		const length = lane.to - lane.from;
		const a = carPose(lane, car, 0);
		const b = carPose(lane, car, length / car.speed);
		expect(b.x).toBeCloseTo(a.x, 6);
		expect(b.z).toBeCloseTo(a.z, 6);
		expect(inLane(lane, a.x, a.z)).toBe(true);
	});
});

describe('furnishInterior', () => {
	it('furnishes the floors, every piece on its floor and none on another', () => {
		const inside = createInteriors(flat).interiorFor(0);
		const placed = furnishInterior(inside);
		expect(placed.length).toBeGreaterThan(20);
		const floors = new Set(inside.floors.map((f) => f.y));
		for (const p of placed) {
			const onFloor = floors.has(p.y);
			const stacked = inside.floors.some((f) => p.y > f.y && p.y < f.y + 1);
			expect(onFloor || stacked, `${p.item} at ${p.y}`).toBe(true);
		}
	});
});
