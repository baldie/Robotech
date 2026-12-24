import { afterEach, describe, expect, it } from 'vitest';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Scene } from '@babylonjs/core/scene';
import { CASING, createCasingPool, ejectCasing } from '../core/gun/casings';
import { createCasingView } from './casingView';

const engines: NullEngine[] = [];
afterEach(() => {
	for (const e of engines.splice(0)) e.dispose();
});

describe('the spent brass as drawn (#2310)', () => {
	it('draws nothing while no casing is live, before the first or after the last (#2493)', () => {
		const engine = new NullEngine();
		engines.push(engine);
		const scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 0, -5), scene);
		const pool = createCasingPool(CASING.cap.desktop);
		const view = createCasingView(scene, pool.casings.length);
		const mesh = scene.getMeshByName('gun brass') as Mesh;
		/** Whether the scene picks it to draw this frame. */
		const drawn = () => {
			scene.render();
			return scene.getActiveMeshes().data.slice(0, scene.getActiveMeshes().length).includes(mesh);
		};

		view.draw(pool);
		expect(drawn()).toBe(false);

		ejectCasing(pool, { x: 3, y: 9, z: 4 }, { x: 1, y: 0, z: 0 }, 0, () => 0.5);
		view.draw(pool);
		expect(mesh.thinInstanceCount).toBe(1);
		expect(drawn()).toBe(true);

		for (const c of pool.casings) c.live = false;
		view.draw(pool);
		expect(drawn()).toBe(false);
		view.dispose();
	});

	it("draws seven other players' brass with this one's in the same one mesh (#3007)", () => {
		const engine = new NullEngine();
		engines.push(engine);
		const scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 0, -5), scene);
		const own = createCasingPool(CASING.cap.desktop);
		const view = createCasingView(scene, own.casings.length);
		const others = Array.from({ length: 7 }, () => createCasingPool(CASING.cap.desktop));
		view.draw(own);
		const meshes = scene.meshes.length;
		const pools = [own, ...others];
		pools.forEach((pool, i) => {
			for (let n = 0; n < pool.cap; n++)
				ejectCasing(pool, { x: i * 20, y: 9, z: 4 }, { x: 1, y: 0, z: 0 }, 0, () => 0.5);
		});
		view.draw(own, ...others);
		const mesh = scene.getMeshByName('gun brass') as Mesh;
		expect(mesh.thinInstanceCount).toBe(8 * CASING.cap.desktop);
		expect(scene.meshes).toHaveLength(meshes);
		// Each where its own pool has it, the last player's too.
		const xs = mesh.thinInstanceGetWorldMatrices().map((m) => m.getTranslation().x);
		expect(new Set(xs)).toEqual(new Set(pools.map((_, i) => i * 20)));
		// The others gone: this player's alone.
		view.draw(own);
		expect(mesh.thinInstanceCount).toBe(CASING.cap.desktop);
		view.dispose();
	});
});
