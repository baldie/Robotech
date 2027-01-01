// The Earth town's whole gas stations as drawn (#4019), and as they go down.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { townLayout } from '../../core/earth/town';
import { shadowOptOut } from '../shadowPolicy';
import { coplanarOverlaps } from './coplanar';
import { createGasStationView } from './gasStationView';
import { CITY_LOOK } from './looks';

const whole = (seed: number) => townLayout(seed, false, true, true, true);
const viewOf = (layout: ReturnType<typeof whole>) =>
	createGasStationView(new Scene(new NullEngine()), layout, CITY_LOOK);

describe('a whole gas station, drawn (#4019)', () => {
	it('is drawn at each station where its boxes are, and at none of today’s wrecks', () => {
		const layout = whole(5);
		const view = viewOf(layout);
		expect(view?.meshes).toHaveLength(2);
		expect(viewOf(townLayout(5))).toBeNull();
		const stations = layout.buildings.filter((b) => b.prefab?.whole);
		view!.meshes.forEach((mesh, k) => {
			const { minimum: lo, maximum: hi } = mesh.getBoundingInfo().boundingBox;
			const { parts } = stations[k]!;
			// No further out than a hand from what stops a pilot or a round.
			expect(Math.abs(lo.x - Math.min(...parts.map((p) => p.x0)))).toBeLessThan(0.15);
			expect(Math.abs(hi.x - Math.max(...parts.map((p) => p.x1)))).toBeLessThan(0.15);
			expect(Math.abs(lo.z - Math.min(...parts.map((p) => p.z0)))).toBeLessThan(0.15);
			expect(Math.abs(hi.z - Math.max(...parts.map((p) => p.z1)))).toBeLessThan(0.15);
			expect(Math.abs(hi.y - Math.max(...parts.map((p) => p.y1)))).toBeLessThan(0.15);
			expect(shadowOptOut(mesh)).toBeUndefined();
		});
	});

	it.each([1, 5, 9, 42])('has no two of its faces fighting (seed %i)', (seed) => {
		const view = viewOf(whole(seed));
		expect(view).not.toBeNull();
		for (const mesh of view!.meshes) {
			const found = coplanarOverlaps(
				[...mesh.getVerticesData('position')!],
				[...mesh.getIndices()!],
				{ limit: 20 }
			);
			expect(found.map(({ at, area }) => ({ at, area }))).toEqual([]);
		}
	});

	it('shudders and sinks as the station falls, is gone once it is rubble, and stands again in a new run', () => {
		const layout = whole(5);
		const id = layout.buildings.findIndex((b) => b.prefab?.whole);
		const view = viewOf(layout);
		expect(view).not.toBeNull();
		const [mesh, other] = view!.meshes;
		view!.fell(id);
		expect(mesh!.isEnabled()).toBe(true);
		view!.move(id, 0.1, -2, -0.1);
		expect(mesh!.position.asArray()).toEqual([0.1, -2, -0.1]);
		expect(other!.position.asArray()).toEqual([0, 0, 0]);
		view!.settle(id);
		expect([mesh!.isEnabled(), other!.isEnabled()]).toEqual([false, true]);
		view!.reset();
		expect(mesh!.isEnabled()).toBe(true);
		expect(mesh!.position.asArray()).toEqual([0, 0, 0]);
	});
});
