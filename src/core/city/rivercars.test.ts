// River City's cars (#1044, David's answer 7 on the city upgrade): every car
// one of the pack's six, some with a door left open, a blown one leaving rubble.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { standInsOf } from './budget';
import { rubbleFor, rubbleMeasure } from './carRubble';
import { leftOpen, OPEN_DOORS, parkedCars, type Placement } from './dressing';
import { evacuate } from './evacuation';
import { dressCity } from './dressing';
import {
	CAR_RUBBLE,
	carSet,
	isCar,
	ITEM_SIZES,
	ITEM_TRIANGLES,
	itemSize,
	OLD_CARS,
	openDoor,
	PROCEDURAL_ITEMS,
	RIVER_CARS,
	shut,
	type ItemRef
} from './kits';
import { cityLayout, withOldCars } from './layout';
import { macrossCity } from './levels';
import { breakKindOf } from './breakables';
import { massOf } from './breakThrough';
import { seeded } from '../breach/random';
import { pickCars } from './pick';

const CARS: readonly ItemRef[] = [
	...new Set([...RIVER_CARS.car, ...RIVER_CARS.sedan, ...RIVER_CARS.van])
];

describe('River City’s six cars (#1044)', () => {
	it('are every car the standard city has, and the old kits only with `?cars=old`', () => {
		expect(CARS).toHaveLength(6);
		expect(pickCars('')).toBe('river');
		expect(pickCars('?cars=old')).toBe('old');
		expect(carSet()).toBe(RIVER_CARS);
		expect(carSet(true)).toBe(OLD_CARS);
		for (const seed of [3, 7])
			for (const layout of [cityLayout(seed), macrossCity(seed)]) {
				const all = [
					...parkedCars(layout),
					...evacuate(layout, { lowPower: false }, dressCity(layout, { lowPower: false })).cars
				];
				expect(all.length).toBeGreaterThan(50);
				expect(
					all.every((c) => c.item.startsWith('rivercars/')),
					`${seed}`
				).toBe(true);
				const old = withOldCars(layout);
				expect(parkedCars(old).some((c) => c.item.startsWith('rivercars/'))).toBe(false);
			}
	});

	it('are each shut, open and far, at most 3,500 triangles near, a car of every kind', () => {
		let sum = 0;
		for (const car of CARS) {
			for (const cut of [car, openDoor(car), `${car}.far` as ItemRef]) {
				expect(ITEM_SIZES[cut], cut).toBeDefined();
				expect(isCar(cut), cut).toBe(true);
				expect(breakKindOf(cut), cut).toBe('car');
			}
			expect(ITEM_TRIANGLES[car]).toBeLessThanOrEqual(3500);
			expect(ITEM_TRIANGLES[openDoor(car)]).toBeLessThanOrEqual(3500);
			expect(ITEM_TRIANGLES[`${car}.far` as ItemRef]).toBe(36);
			expect(massOf(openDoor(car))).toBe(massOf(car));
			sum += ITEM_TRIANGLES[car]!;
		}
		// The spec's mean: no heavier than the old cars' 3,443.
		expect(sum / CARS.length).toBeLessThanOrEqual(3443);
	});

	it('stand, are spaced and collide shut with the door open, and draw the shut hull far off', () => {
		for (const car of CARS) {
			const open = openDoor(car);
			expect(open).toBe(`${car}.open`);
			expect(shut(open)).toBe(car);
			expect(openDoor(open)).toBe(open);
			expect(itemSize(open)).toEqual(itemSize(car));
			// The door sticks out on one side, less than a metre.
			const out = ITEM_SIZES[open]![0] - ITEM_SIZES[car]![0];
			expect(out).toBeGreaterThan(0.4);
			expect(out).toBeLessThan(1);
			for (const lowPower of [false, true])
				expect(standInsOf(open, lowPower).map((s) => s.item)).toEqual([`${car}.far`]);
		}
		// The old kits have no open door.
		for (const car of [...OLD_CARS.car, ...OLD_CARS.van]) expect(openDoor(car)).toBe(car);
	});

	it('leave about one door in six open on the streets, more in the jams, on a stream of their own', () => {
		const cars = parkedCars(macrossCity(11));
		const open = cars.filter((c) => c.item.endsWith('.open')).length / cars.length;
		expect(open).toBeGreaterThan(OPEN_DOORS.street * 0.6);
		expect(open).toBeLessThan(OPEN_DOORS.street * 1.4);
		// The same spots as the cars shut: opening a door moves nothing.
		const placed = cars.map((c) => ({ ...c, item: shut(c.item) }));
		const again = leftOpen(placed, seeded(1), 1);
		again.forEach((c, i) => {
			expect([c.x, c.z, c.yaw]).toEqual([placed[i]!.x, placed[i]!.z, placed[i]!.yaw]);
			expect(c.item).toBe(openDoor(placed[i]!.item));
		});
		expect(OPEN_DOORS.jam).toBeGreaterThan(OPEN_DOORS.street);
	});

	it('write their doors’ and wheels’ pivots to kits.json for a later drivable car', () => {
		const kits = JSON.parse(readFileSync('public/assets/kits/kits.json', 'utf8')) as {
			id: string;
			pivots?: Record<string, Record<string, [number, number, number]>>;
		}[];
		const pivots = kits.find((k) => k.id === 'rivercars')!.pivots!;
		for (const car of CARS) {
			const p = pivots[car.slice('rivercars/'.length)]!;
			const wheels = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'].map((w) => p[w]!);
			for (const w of wheels) expect(w[1]).toBeGreaterThan(0.25);
			// Turned half round in the bake: the front wheels at +z, as every kit's front.
			expect(wheels[0]![2]).toBeGreaterThan(1);
			expect(wheels[2]![2]).toBeLessThan(-1);
			expect(Object.keys(p).filter((n) => n.startsWith('Door_')).length).toBeGreaterThanOrEqual(2);
		}
	});
});

describe('a blown car’s rubble (#1044)', () => {
	it('is built as core/city/kits says: under 40 triangles, low, about a car’s footprint', () => {
		for (const item of CAR_RUBBLE) {
			const m = rubbleMeasure(item);
			expect(m).toEqual(PROCEDURAL_ITEMS[item]);
			expect(m.triangles).toBeLessThanOrEqual(40);
			expect(m.size[1]).toBeLessThan(0.7);
			expect(m.size[2]).toBeGreaterThan(3);
			expect(isCar(item)).toBe(false);
			expect(breakKindOf(item)).toBeNull();
			expect(standInsOf(item, false)).toEqual([]);
		}
	});

	it('is one of the three by where its car stood, the same every visit', () => {
		const seen = new Set<string>();
		for (const c of parkedCars(macrossCity(5)) as Placement[]) {
			const r = rubbleFor(c.x, c.z);
			expect(rubbleFor(c.x, c.z)).toBe(r);
			seen.add(r);
		}
		expect(seen.size).toBe(3);
	});
});
