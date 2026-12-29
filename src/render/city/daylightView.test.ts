import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { expect, it } from 'vitest';
import { interiorFor } from '../../core/city/interior';
import { macrossCity } from '../../core/city/levels';
import { townLayout } from '../../core/earth/town';
import { DAY_LOOK, dayMapSteps, dayToneAt, unlitDay, type DayMap } from './daylightView';

const drained = (scene: Scene, inside: Parameters<typeof dayMapSteps>[1]): DayMap | null => {
	const steps = dayMapSteps(scene, inside);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
};

it('shades the pilot in a drawn abandoned house, and nowhere else (#2892)', () => {
	const scene = new Scene(new NullEngine());
	const house = interiorFor(townLayout(5), 8);
	const [x, z] = house.stair.door;
	const { y } = house.floors[0]!;
	expect(dayToneAt(scene, x, y, z)).toEqual([1, 1, 1]);
	const map = drained(scene, house)!;
	const inside = dayToneAt(scene, x, y, z);
	expect(inside[0]).toBeLessThan(0.9);
	expect(inside[0]).toBeGreaterThanOrEqual(DAY_LOOK.dark[0]);
	// Out in the street, and up on its roof.
	expect(dayToneAt(scene, x + 40, y, z)).toEqual([1, 1, 1]);
	expect(dayToneAt(scene, x, 30, z)).toEqual([1, 1, 1]);
	map.dispose();
	expect(dayToneAt(scene, x, y, z)).toEqual([1, 1, 1]);
	// A city's building has none.
	expect(drained(scene, interiorFor(macrossCity(5), 0))).toBeNull();
});

it('gives each GPU daylight map its own id, even for the same house or unlitDay (#3686)', () => {
	const scene = new Scene(new NullEngine());
	const house = interiorFor(townLayout(5), 0);
	const a = drained(scene, house)!;
	const b = drained(scene, house)!;
	const u1 = unlitDay(scene);
	const u2 = unlitDay(scene);
	expect(new Set([a.id, b.id, u1.id, u2.id]).size).toBe(4);
	a.dispose();
	b.dispose();
	u1.dispose();
	u2.dispose();
});
