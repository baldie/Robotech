import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasFloors, interiorFor } from '../../core/city/interior';
import { cityLayout } from '../../core/city/simCity';
import { Geo } from './geometry';
import { hasGeometry } from './index';
import { interiorMeshChecks, sampleIds, special } from './interiorMesh.checks';
import { createInteriorView } from './interiorView';
import { CITY_LOOK } from './looks';

describe('interior meshes (#1384)', () => {
	// A sample: two of every special kind and a spread of the rest.
	interiorMeshChecks([5], (city) => sampleIds(city));

	it('an empty geometry has nothing to draw', () => {
		expect(hasGeometry(new Geo())).toBe(false);
	});

	describe('createInteriorView never builds a mesh from empty data', () => {
		const city = cityLayout('', 5);
		let engine: NullEngine;
		let scene: Scene;
		beforeEach(() => {
			engine = new NullEngine();
			scene = new Scene(engine);
			new FreeCamera('eye', new Vector3(0, 2, 0), scene);
		});
		afterEach(() => {
			scene.dispose();
			engine.dispose();
		});

		const view = (id: number) => {
			const warn = vi.spyOn(console, 'warn');
			const v = createInteriorView(scene, interiorFor(city, id), city.buildings[id]!, CITY_LOOK, {
				furnish: false,
				leaves: false
			});
			const warned = warn.mock.calls.map((c) => String(c[0]));
			warn.mockRestore();
			return { v, warned };
		};

		it('a sealed building’s inside: no mesh, no warning, disposes cleanly', () => {
			const id = city.buildings.findIndex((b, k) => b.prefab && !hasFloors(interiorFor(city, k)));
			expect(id).toBeGreaterThanOrEqual(0);
			const before = scene.meshes.length;
			const { v, warned } = view(id);
			expect(v.meshes).toEqual([]);
			expect(v.stats.triangles).toBe(0);
			expect(scene.meshes.length).toBe(before);
			expect(warned.filter((w) => w.includes('empty array'))).toEqual([]);
			expect(() => scene.render()).not.toThrow();
			v.dispose();
		});

		it('an ordinary building’s inside: its meshes, no warning', () => {
			const id = city.buildings.findIndex(
				(b, k) => !special(b) && interiorFor(city, k).floors.length > 1
			);
			const { v, warned } = view(id);
			expect(v.meshes.length).toBeGreaterThan(0);
			expect(v.stats.triangles).toBeGreaterThan(0);
			expect(warned.filter((w) => w.includes('empty array'))).toEqual([]);
			v.dispose();
		});
	});
});
