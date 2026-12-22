import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { BACKDROP_GROUP, WORLD_GROUP } from '../groups';
import { cityLayout } from '../../core/city/layout';
import { createCity } from './index';
import { tramState } from '../../core/city/trams';
import { levelsOf, macrossCity } from '../../core/city/levels';
import { CITY_LOOK } from './looks';

describe('createCity', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const fighter = new Mesh('fighter', scene);
	fighter.renderingGroupId = WORLD_GROUP;
	const battle = new Mesh('battle hull', scene);
	battle.renderingGroupId = BACKDROP_GROUP;
	const view = createCity(scene, cityLayout(3), { lowPower: true, look: CITY_LOOK });

	it('lets go of its vertex arrays once they are on the GPU', () => {
		expect(view.meshes.length).toBeGreaterThan(10);
		// The count survives the arrays going.
		expect(view.stats.triangles).toBeGreaterThan(100_000);
		for (const mesh of view.meshes) {
			const positions = mesh.getVertexBuffer(VertexBuffer.PositionKind);
			expect(positions, mesh.name).not.toBeNull();
			expect(positions!.getData(), mesh.name).toBeNull();
		}
	});

	it('lights only the city and what is passed in with its daylight', () => {
		const daylight = scene.getLightByName('City daylight')!;
		expect(daylight.includedOnlyMeshes.length).toBeGreaterThan(0);
		for (const mesh of view.meshes) expect(daylight.includedOnlyMeshes).toContain(mesh);
		expect(daylight.includedOnlyMeshes).toContain(fighter);
		expect(daylight.includedOnlyMeshes).not.toContain(battle);
	});

	it('draws the trams with no holds once a new run gives none (#2544)', () => {
		const tramView = createCity(scene, macrossCity(7), { lowPower: true, look: CITY_LOOK });
		const line = levelsOf(macrossCity(7)).tram!;
		const frame = () => scene.onBeforeRenderObservable.notifyObservers(scene);
		const t = 100;
		tramView.tramAt?.(t, [4400, 0]);
		frame();
		expect(tramView.trams?.()[0]).toEqual(tramState(line, 0, t, 4400));
		// A new run passes no holds: the old run's must not linger.
		tramView.tramAt?.(t);
		frame();
		expect(tramView.trams?.()[0]).toEqual(tramState(line, 0, t, 0));
	});
});
