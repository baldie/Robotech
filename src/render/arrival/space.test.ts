import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { cityLayout } from '../../core/city/layout';
import { wallBreach } from '../../core/arrival/wall';
import type { CeilingBreach } from '../../core/arrival/arrival';
import { DIORAMA, breachOpening } from '../../core/arrival/diorama';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { pickHole } from '../../core/waves/raid';
import { breachCut, loadArrivalCity, type ArrivalCity } from './index';
import { doorway, wallGeometry } from './wall';

/** How far behind `breach`'s wall `mesh` reaches, at its deepest, metres. */
function reach(mesh: AbstractMesh, breach: CeilingBreach): number {
	const p = mesh.getVerticesData('position')!;
	let deepest = -Infinity;
	for (let i = 0; i < p.length; i += 3) {
		const into =
			(p[i]! - breach.hole.x) * breach.heading.x + (p[i + 2]! - breach.hole.z) * breach.heading.z;
		deepest = Math.max(deepest, -into);
	}
	return deepest;
}

describe('a space diorama behind every breach, drawn (#1398)', () => {
	let scene: Scene;
	let city: ArrivalCity;
	let holes: CeilingBreach[];
	const mesh = (name: string) => scene.meshes.find((m) => m.name === name);
	beforeAll(() => {
		scene = new Scene(new NullEngine());
		city = loadArrivalCity(scene, '?cityseed=3', { lowPower: false, graze: defaultGrazeTuning });
		city.show(true);
		holes = [];
		for (const wave of [1, 2, 3]) holes.push(pickHole(city.hall, city.breach, holes, 4, wave));
		city.holes(holes, [true, true, false], 0);
	});
	afterAll(() => scene.dispose());

	it('stands a box the full depth behind the doors and behind each raid’s hole', () => {
		const door = mesh('Wall door space');
		expect(door).toBeDefined();
		expect(reach(door!, city.breach)).toBeCloseTo(DIORAMA.depth);
		holes.forEach((hole, i) => {
			const space = mesh(`Raid hole space ${i}`);
			expect(space, `hole ${i}`).toBeDefined();
			expect(reach(space!, hole)).toBeCloseTo(DIORAMA.depth);
		});
	});

	it('cuts the hold’s wall out in each opening, and puts it back whole on a replay', () => {
		const hold = mesh('City hold')!;
		expect(hold.material?.name).toBe('City hold, its breaches cut');
		city.show(false);
		city.show(true);
		city.holes([], [], 0);
		// The doors' cut stays: their box is still behind them.
		expect(hold.material?.name).toBe('City hold, its breaches cut');
		city.holes(holes, [true, true, true], 0);
		expect(mesh('Raid hole space 2')).toBeDefined();
	});

	it('leaves the opening clear of the wound’s soot, so the box shows through', () => {
		const doors = wallBreach(cityLayout(7));
		const open = doorway(doors);
		const g = wallGeometry(doors, { open, frame: false });
		for (let i = 0; i < g.positions.length; i += 3) {
			const u = (g.positions[i + 2]! - doors.hole.z) / open.u;
			const v = (g.positions[i + 1]! - doors.hole.y) / open.v;
			expect(Math.max(Math.abs(u), Math.abs(v))).toBeGreaterThan(1 - 1e-9);
		}
		expect(open).toEqual(breachOpening(doors, true));
	});
});

describe('the newest raid hole is always cut, however many the run has (#2559)', () => {
	it('keeps the newest hole in the hold’s cut at eight holes and beyond', () => {
		const scene = new Scene(new NullEngine());
		const city = loadArrivalCity(scene, '?cityseed=3', {
			lowPower: false,
			graze: defaultGrazeTuning
		});
		city.show(true);
		const holes: CeilingBreach[] = [];
		for (let wave = 1; wave <= 11; wave++) {
			holes.push(pickHole(city.hall, city.breach, holes, 4, wave));
			city.holes(
				holes,
				holes.map(() => false),
				0
			);
			if (holes.length < 7) continue; // eight cuts with the doors: the ninth is the first dropped
			const material = scene.meshes.find((m) => m.name === 'City hold')!.material as unknown;
			const centres = (material as unknown as { _vectors4Arrays: Record<string, number[]> })
				._vectors4Arrays.holes!;
			const newest = breachCut(holes[holes.length - 1]!, false).centre;
			const found = Array.from({ length: centres.length / 4 }, (_, i) => i).some(
				(i) =>
					Math.abs(centres[i * 4]! - newest.x) < 1e-6 &&
					Math.abs(centres[i * 4 + 2]! - newest.z) < 1e-6
			);
			expect(found, `${holes.length} holes: the newest is cut`).toBe(true);
		}
		scene.dispose();
	});
});
