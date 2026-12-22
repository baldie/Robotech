import { describe, expect, it } from 'vitest';
import { itemSize } from './kits';
import { macrossCity } from './levels';
import { interiorFor } from './interior';
import { drawnTriangles, floorArea, furnishOfficeFloor } from './office';
import { officeFloor, WRECK, wreckFloor } from './wreck';

const layout = macrossCity(5);
// A handful of buildings, each its first two floors: enough to see every rule bite.
const insides = [0, 7, 19, 40, 66].map((id) => interiorFor(layout, id));
const floors = insides.flatMap((inside) =>
	[0, 1]
		.filter((k) => k < inside.floors.length)
		.map((k) => ({ inside, k, intact: furnishOfficeFloor(inside, k) }))
);

describe('a badly hurt building’s offices (#531)', () => {
	it('are the same wreck every time: seeded by the building and floor', () => {
		for (const { inside, k, intact } of floors.slice(0, 3))
			expect(wreckFloor(inside, k, intact)).toEqual(wreckFloor(inside, k, intact));
	});

	it('knock things over, strew paper and scorch: the floor reads wrecked', () => {
		let tipped = 0,
			papers = 0,
			charred = 0,
			total = 0;
		for (const { inside, k, intact } of floors) {
			const w = wreckFloor(inside, k, intact);
			tipped += w.filter((p) => p.tip).length;
			papers += w.filter((p) => p.item === 'office/paper').length;
			papers -= intact.filter((p) => p.item === 'office/paper').length;
			charred += w.filter((p) => (p.char ?? 0) > 0).length;
			total += w.length;
		}
		expect(tipped).toBeGreaterThan(10);
		expect(papers).toBeGreaterThan(10);
		expect(charred / total).toBeGreaterThan(0.3);
	});

	it('never costs the floor more triangles than it had standing (office FLOOR_TRIANGLES)', () => {
		for (const { inside, k, intact } of floors) {
			const area = floorArea(inside.floors[k]!.outline);
			const sum = (list: typeof intact) =>
				list.reduce((n, p) => n + drawnTriangles(p.item, area), 0);
			expect(sum(wreckFloor(inside, k, intact))).toBeLessThanOrEqual(sum(intact) + 1e-6);
		}
	});

	it('leaves the walls and their cladding where they were', () => {
		for (const { inside, k, intact } of floors) {
			const walls = (list: typeof intact) => list.filter((p) => p.item.startsWith('office/wall-'));
			expect(walls(wreckFloor(inside, k, intact))).toEqual(walls(intact));
		}
	});

	it('lays what it knocks over flat on the floor: lifted by its own depth, never under the slab', () => {
		for (const { inside, k, intact } of floors) {
			const floor = inside.floors[k]!;
			for (const p of wreckFloor(inside, k, intact)) {
				expect(p.y).toBeGreaterThanOrEqual(floor.y - 1e-6);
				if (!p.tip) continue;
				const [, , d] = itemSize(p.item);
				expect(p.rise).toBeCloseTo((d * p.scale) / 2, 6);
				expect(Math.abs(p.tip)).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
			}
		}
	});

	it('drops what it knocks off a desk inside the floor, clear of the stair hole', () => {
		for (const { inside, k, intact } of floors) {
			const floor = inside.floors[k]!;
			const hole = floor.floorHole;
			const was = new Set(intact.map((p) => `${p.x},${p.z}`));
			for (const p of wreckFloor(inside, k, intact)) {
				if (was.has(`${p.x},${p.z}`) || p.y > floor.y + 1e-6) continue;
				if (hole)
					expect(p.x > hole.x0 && p.x < hole.x1 && p.z > hole.z0 && p.z < hole.z1).toBe(false);
			}
		}
	});

	it('officeFloor is the plain floor until the building is badly hurt', () => {
		const { inside, k, intact } = floors[0]!;
		expect(officeFloor(inside, k, false)).toBe(intact);
		expect(officeFloor(inside, k, true)).toEqual(wreckFloor(inside, k, intact));
		// Asked again (the view, the collision), the same list.
		expect(officeFloor(inside, k, true)).toBe(officeFloor(inside, k, true));
	});

	it('scorches within its range', () => {
		for (const { inside, k, intact } of floors.slice(0, 4))
			for (const p of wreckFloor(inside, k, intact))
				if (p.char) {
					expect(p.char).toBeGreaterThanOrEqual(WRECK.char[0]);
					expect(p.char).toBeLessThanOrEqual(WRECK.char[1]);
				}
	});
});

describe('a badly hurt home’s flats (#1290)', () => {
	// Every room use, on a floor forced to it: each piece of the rooms kit is seen wrecked.
	const inside = interiorFor(layout, 0);
	const k = inside.floors.findIndex((f) => f.plan === 'corridor');
	const forced = (['living', 'kitchen', 'bedroom'] as const).map((use) =>
		furnishOfficeFloor(inside, k, use)
	);

	it('wrecks the flats by size: tables shoved, small pieces knocked over, never dearer than standing', () => {
		const area = floorArea(inside.floors[k]!.outline);
		const sum = (list: readonly { item: string }[]) =>
			list.reduce((n, p) => n + drawnTriangles(p.item as `rooms/${string}`, area), 0);
		let tipped = 0,
			twisted = 0;
		for (const intact of forced) {
			const w = wreckFloor(inside, k, intact);
			expect(sum(w)).toBeLessThanOrEqual(sum(intact) + 1e-6);
			expect(w.length).toBe(intact.length);
			tipped += w.filter((p) => p.tip).length;
			twisted += w.filter((p, i) => p.yaw !== intact[i]!.yaw).length;
			// Nothing tall falls, and nothing hung moves.
			w.forEach((p, i) => {
				if (p.tip) expect(itemSize(p.item)[1]).toBeLessThanOrEqual(WRECK.tipTallest);
				if (intact[i]!.y - inside.floors[k]!.y > 0.3) expect(p).toMatchObject(intact[i]!);
			});
		}
		expect(tipped).toBeGreaterThan(0);
		expect(twisted).toBeGreaterThan(0);
	});
});
