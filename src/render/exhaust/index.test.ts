import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Effect } from '@babylonjs/core/Materials/effect';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, expect, it, vi } from 'vitest';
import { CRAFTS } from '../../core/craft';
import { BURNER } from '../../core/exhaust/plume';
import { createExhaust } from './index';

afterEach(() => vi.restoreAllMocks());

it('compiles a plume shader when the burner is built, so the first frame it shows does not stall (#91 review)', async () => {
	const compile = vi.spyOn(ShaderMaterial.prototype, 'forceCompilationAsync');
	const engine = new NullEngine();
	const scene = new Scene(engine);
	try {
		const exhaust = createExhaust(scene, BURNER);
		const parent = new TransformNode('pivot', scene);
		const burner = exhaust.craft(
			'Intruder',
			parent,
			CRAFTS.queadluun.nozzles,
			exhaust.look!.queadluun
		);
		expect(compile).toHaveBeenCalledWith(burner.mesh);
		await expect(burner.compiled).resolves.toBeUndefined();
	} finally {
		scene.dispose();
		engine.dispose();
	}
});

it('hands the material one shape table and updates it in place, so a frame allocates none', () => {
	const setArray4 = vi.spyOn(ShaderMaterial.prototype, 'setArray4');
	const uploaded = vi.spyOn(Effect.prototype, 'setArray4');
	const engine = new NullEngine();
	const scene = new Scene(engine);
	try {
		const exhaust = createExhaust(scene, BURNER);
		const parent = new TransformNode('pivot', scene);
		const burner = exhaust.craft('Veritech', parent, CRAFTS.queadluun.nozzles, BURNER.veritech);
		new FreeCamera('eye', new Vector3(0, 0, -30), scene);
		scene.render();
		scene.render();
		expect(setArray4).toHaveBeenCalledTimes(1);
		const table = setArray4.mock.calls[0]![1];
		// Both frames upload that same array, not a copy.
		const frames = uploaded.mock.calls.filter(([name]) => name === 'shape');
		expect(frames).toHaveLength(2);
		for (const [, array] of frames) expect(array).toBe(table);
		const idle = [...table];
		burner.drive(1, 1000);
		expect(table).not.toEqual(idle);
		expect(table[0]).toBeGreaterThan(idle[0]!);
	} finally {
		scene.dispose();
		engine.dispose();
	}
});
