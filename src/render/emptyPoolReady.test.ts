// The loading card's wait ends with an empty pool in the scene (#3412).
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { biomeReady, firstFrames } from './biomeReady';
import { BACKDROP_SETTLED, CITY_PROPS_SETTLED } from './settle';
import { compileAsWebGL } from './webglReady.checks';

const CAP_MS = 2000;

describe('an empty pool whose instances have colours (#3412)', () => {
	let engine: NullEngine;
	let scene: Scene;
	let refused: ReadonlySet<string>;
	beforeEach(() => {
		vi.useFakeTimers();
		engine = new NullEngine();
		refused = compileAsWebGL(engine);
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	function pool() {
		const mesh = CreateBox('pool', {}, scene);
		mesh.material = new StandardMaterial('pool', scene);
		mesh.thinInstanceSetBuffer('matrix', new Float32Array(4 * 16), 16, false);
		mesh.thinInstanceSetBuffer('color', new Float32Array(4 * 4), 4, false);
		mesh.thinInstanceCount = 0;
		mesh.setEnabled(false);
		return mesh;
	}
	/** Renders until `wait` ends, or well past its cap. */
	async function drawn<T>(wait: Promise<T>): Promise<T> {
		let over = false;
		void wait.then(() => (over = true));
		for (let i = 0; i < 300 && !over; i++) {
			scene.render();
			await vi.advanceTimersByTimeAsync(16);
		}
		return wait;
	}
	const card = () =>
		drawn(
			biomeReady(scene, {
				city: true,
				precompile: true,
				capMs: CAP_MS,
				target: { [BACKDROP_SETTLED]: true, [CITY_PROPS_SETTLED]: true }
			})
		);

	it('never holds the loading card to its cap, and stays empty', async () => {
		const mesh = pool();
		expect(await card(), 'gave up at the cap').toBe(true);
		expect([...refused]).toEqual([]);
		expect(mesh.hasThinInstances).toBe(false);
		expect(mesh.isEnabled()).toBe(false);
	});

	it('nor once it has been drawn and is empty again', async () => {
		const mesh = pool();
		mesh.setEnabled(true);
		mesh.thinInstanceCount = 2;
		scene.render();
		mesh.thinInstanceCount = 0;
		mesh.setEnabled(false);
		expect(await card(), 'gave up at the cap').toBe(true);
		await drawn(firstFrames(scene, CAP_MS));
		expect([...refused]).toEqual([]);
	});
});
