// The roof car (#1857): one car parked in a bay on the parking garage's roof,
// never a truck or a taxi, its top speed 1.25 times its model's.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import {
	boardCar,
	boosted,
	DRIVE,
	drivableCars,
	forwardSpeed,
	STILL,
	stepDrive,
	type Drive,
	type ParkedCar
} from '../drive/drive';
import { dressCity, type Placement } from './dressing';
import { isCar, itemSize } from './kits';
import type { CityLayout } from './layout';
import { placeRect } from './prefabs';
import { ROOF_BAY, ROOF_CAR_MODELS, ROOF_CAR_TOP, roofCar } from './roofCar';
import { cityLayout } from './simCity';
import { carsOf, cityWorld, footBoxes, solidBoxes } from '../world/city';
import { mindWorld } from '../mind/world';
import { standingCars } from './dressing';

const SEEDS = [1, 2, 5];
const layouts = SEEDS.map((seed) => cityLayout('?biome=city', seed));
const garageOf = (layout: CityLayout) =>
	layout.buildings.find((b) => b.prefab?.id === 'parking_garage')!.prefab!;

/** Just the garage, for the model's draw across many seeds without building a city each time. */
const bare = (seed: number, yaw = Math.PI): CityLayout =>
	({
		seed,
		buildings: [{ prefab: { id: 'parking_garage', x: 100, y: 0.15, z: -40, yaw } }]
	}) as unknown as CityLayout;

describe('the roof car (#1857)', () => {
	it('parks exactly one car on the garage roof of every city', () => {
		for (const layout of layouts) {
			const g = garageOf(layout);
			const roof = placeRect({ x0: -10, x1: 10, z0: -16, z1: 16 }, g.x, g.z, g.yaw);
			const onRoof = dressCity(layout, { lowPower: false }).filter(
				(p) =>
					isCar(p.item) &&
					p.y > g.y + 5 &&
					p.x > roof.x0 &&
					p.x < roof.x1 &&
					p.z > roof.z0 &&
					p.z < roof.z1
			);
			expect(onRoof).toHaveLength(1);
			expect(onRoof[0]!.y).toBeCloseTo(g.y + ROOF_BAY.top, 6);
			expect(onRoof[0]!.topScale).toBe(ROOF_CAR_TOP);
		}
	});

	it('stands square inside its bay, nose in, clear of the ramp lane and the stairwell', () => {
		for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
			const layout = bare(7, yaw);
			const g = garageOf(layout);
			const c = roofCar(layout)!;
			const [w, , d] = itemSize(c.item);
			// Its corners, into the garage's frame (as drawn, then the pack's x flipped back).
			const local = (x: number, z: number) => {
				const dx = x - g.x,
					dz = z - g.z;
				const cs = Math.cos(g.yaw),
					sn = Math.sin(g.yaw);
				return { u: -(dx * cs - dz * sn), w: dx * sn + dz * cs };
			};
			const nose = { x: Math.sin(c.yaw), z: Math.cos(c.yaw) };
			const right = { x: Math.cos(c.yaw), z: -Math.sin(c.yaw) };
			const lo = local(c.x + nose.x, c.z + nose.z);
			const mid = local(c.x, c.z);
			// Nose in: toward -x of the garage's frame, away from the ramp's aisle.
			expect(lo.u - mid.u).toBeCloseTo(-1, 6);
			expect(lo.w - mid.w).toBeCloseTo(0, 6);
			for (const a of [-1, 1])
				for (const b of [-1, 1]) {
					const p = local(
						c.x + nose.x * a * (d / 2) + right.x * b * (w / 2),
						c.z + nose.z * a * (d / 2) + right.z * b * (w / 2)
					);
					// Inside the bay's lines (2.6 m apart about its middle, 5 m long).
					expect(p.u).toBeGreaterThan(ROOF_BAY.x0 - 1e-3);
					expect(p.u).toBeLessThan(ROOF_BAY.x1 + 1e-3);
					expect(Math.abs(p.w - ROOF_BAY.z)).toBeLessThan(1.3);
					// Off the ramp's opening (x 6.4 on) and the stairwell (x under -6.75, z over 10.33).
					expect(p.u).toBeLessThan(6.4);
					expect(p.u > -6.75 || p.w < 10.33).toBe(true);
				}
		}
	});

	it('is never a truck, a van or a taxi, and its model comes from the seed', () => {
		expect(ROOF_CAR_MODELS).not.toContain('rivercars/taxi');
		expect(ROOF_CAR_MODELS).not.toContain('rivercars/van');
		const seen = new Set<string>();
		for (let seed = 0; seed < 400; seed++) {
			const item = roofCar(bare(seed))!.item;
			expect(ROOF_CAR_MODELS).toContain(item);
			expect(drivableCars([roofCar(bare(seed))!])[0]!.cls).not.toBe('van');
			expect(roofCar(bare(seed))!.item).toBe(item);
			seen.add(item);
		}
		expect(seen.size).toBe(ROOF_CAR_MODELS.length);
	});

	it('is solid where it stands: to the pilot, to rounds, and to the foes and the roam guide', () => {
		const layout = layouts[1]!;
		const c = roofCar(layout)!;
		const world = cityWorld(layout);
		const at = (b: Box) => Math.hypot(b.center.x - c.x, b.center.z - c.z) < 0.01;
		const mine = [...carsOf(world)].filter(([, p]) => p.x === c.x && p.z === c.z);
		expect(mine).toHaveLength(1);
		expect(solidBoxes(world).some(at)).toBe(true);
		expect(footBoxes(world).some(at)).toBe(true);
		expect(standingCars(layout).at(-1)).toEqual(c);
		expect(
			mindWorld(layout).things.some((t) => t.category === 'car' && t.x === c.x && t.z === c.z)
		).toBe(true);
	});

	it('has no roof car in a city without a garage', () => {
		expect(roofCar({ seed: 3, buildings: [] } as unknown as CityLayout)).toBeNull();
	});

	it('leaves every other car of the city as it was', () => {
		for (const layout of layouts) {
			const dressing = dressCity(layout, { lowPower: false });
			const scaled = drivableCars(dressing).filter((c) => c.topScale !== undefined);
			expect(scaled).toHaveLength(1);
			expect(scaled[0]!.topScale).toBe(ROOF_CAR_TOP);
			// The rest of the dressing is what it was with no garage at all: the roof car comes last.
			const noGarage = {
				...layout,
				buildings: layout.buildings.map((b) =>
					b.prefab?.id === 'parking_garage' ? { ...b, prefab: { ...b.prefab, id: 'bank' } } : b
				)
			} as CityLayout;
			const without = dressCity(noGarage, { lowPower: false });
			expect(dressing.slice(0, -1)).toEqual(without);
		}
	});
});

describe('the roof car’s top speed (#1857)', () => {
	const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 });
	const open: FootSurroundings = { near: () => [street] };
	const at = (p: Placement): Placement => ({ ...p, x: 0, y: 0, z: 0, yaw: 0 });

	function topOf(car: ParkedCar, sprint: boolean): number {
		let d: Drive = boardCar({ car, runs: true }, []);
		for (let t = 0; t < 40_000; t += STEP_MS)
			d = stepDrive(d, car, { ...STILL, forward: 1, sprint }, open, STEP_MS).drive;
		return forwardSpeed(d);
	}

	it('runs 1.25 times its model’s top, and the boost multiplies on top', () => {
		for (const item of ROOF_CAR_MODELS) {
			const roof = { ...roofCar(bare(1))!, item };
			const stock: Placement = { ...roof };
			delete (stock as { topScale?: number }).topScale;
			const [fast, plain] = drivableCars([at(roof), at(stock)]);
			expect(plain!.topScale).toBeUndefined();
			const k = DRIVE.classes[plain!.cls];
			expect(topOf(plain!, false)).toBeCloseTo(k.top, 1);
			expect(topOf(fast!, false)).toBeCloseTo(k.top * ROOF_CAR_TOP, 1);
			expect(topOf(fast!, true)).toBeCloseTo(boosted(k, 1).top * ROOF_CAR_TOP, 1);
		}
	});
});
