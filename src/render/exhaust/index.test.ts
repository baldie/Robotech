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

it('drives a foe’s feet on their own thrust, and the player’s with the craft’s (#785)', () => {
	const setArray4 = vi.spyOn(ShaderMaterial.prototype, 'setArray4');
	const engine = new NullEngine();
	const scene = new Scene(engine);
	// The shape table: four groups (main, boost, vernier, foot) of eight vec4s; x of the first is the body's length.
	const length = (table: number[], group: number) => table[group * 8 * 4]!;
	const MAIN = 0,
		FOOT = 3;
	try {
		const exhaust = createExhaust(scene, BURNER);
		const foe = exhaust.craft(
			'Intruder',
			new TransformNode('foe', scene),
			CRAFTS.queadluun.nozzles,
			BURNER.queadluun
		);
		const foeTable = setArray4.mock.calls[0]![1];
		foe.drive(0.75, 1000);
		// Airborne at full main thrust, but the feet have not been asked: as the player's, they follow it.
		expect(length(foeTable, FOOT)).toBeGreaterThan(0);
		foe.driveFeet(0, 1000);
		expect(foe.feet).toBeCloseTo(0, 3);
		expect(length(foeTable, FOOT)).toBeCloseTo(0, 1);
		const main = length(foeTable, MAIN);
		foe.driveFeet(1, 1000);
		expect(foe.feet).toBeGreaterThan(0.95);
		expect(length(foeTable, FOOT)).toBeGreaterThan(0);
		expect(length(foeTable, MAIN)).toBe(main);
		expect(foe.thrust).toBeCloseTo(0.75, 2);

		const player = exhaust.craft(
			'Guardian feet',
			new TransformNode('leg', scene),
			[
				{
					position: { x: 0, y: 0, z: 0 },
					direction: { x: 0, y: 0, z: 1 },
					radius: 1,
					group: 'foot'
				}
			],
			BURNER.veritech
		);
		const playerTable = setArray4.mock.calls[1]![1];
		player.drive(1, 1000);
		expect(player.feet).toBe(player.thrust);
		expect(length(playerTable, FOOT)).toBeGreaterThan(0);
	} finally {
		scene.dispose();
		engine.dispose();
	}
});
