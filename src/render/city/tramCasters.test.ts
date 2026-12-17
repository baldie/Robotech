import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { levelsOf, macrossCity } from '../../core/city/levels';
import { createTrains } from './index';
import { CITY_LOOK } from './looks';
import { gatherWorldCasters } from './worldCasters';

/** A cascade's square 120 m across round `x`, read off each mesh's world bounds as the rig's is. */
const squareAt = (x: number) => (m: AbstractMesh) => {
	const box = m.getBoundingInfo().boundingBox;
	return box.maximumWorld.x >= x - 60 && box.minimumWorld.x <= x + 60;
};

describe('the trams among the world casters (#1856)', () => {
	it('picks a tram that has run away from its spawn, by where it is now', () => {
		const scene = new Scene(new NullEngine());
		const line = levelsOf(macrossCity(7)).tram!;
		const material = new ShaderMaterial('city', scene, { vertex: 'x', fragment: 'x' });
		const trains = createTrains(scene, line, material, CITY_LOOK);
		const frame = (x: number) => {
			trains.place([
				{ x, doors: 0 },
				{ x, doors: 0 }
			]);
			// What the scene does to every active mesh once a frame, before the shadow passes.
			for (const m of trains.meshes) m.computeWorldMatrix(true);
		};
		const at = (x: number) =>
			gatherWorldCasters(scene, { x, y: 0, z: line.z }, 1e6, [], squareAt(x)).map((m) => m.name);
		const cars = ['Tram 0', 'Tram 0 doors -', 'Tram 0 doors +', 'Tram 1', 'Tram 1 doors -'];
		// Built at x 0, and picked there.
		frame(0);
		expect(at(0)).toEqual(expect.arrayContaining(cars));
		// 300 m down the line: picked where they are, and gone from the spawn's square.
		frame(300);
		expect(at(300)).toEqual(expect.arrayContaining(cars));
		expect(at(0)).toEqual([]);
	});
});
