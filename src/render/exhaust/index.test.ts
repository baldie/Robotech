import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Effect } from '@babylonjs/core/Materials/effect';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, expect, it, vi } from 'vitest';
import { CRAFTS } from '../../core/craft';
import { BURNER, thrustTarget } from '../../core/exhaust/plume';
import type { Jet } from '../../core/exhaust/scorch';
import type { ProjectedPlume } from '../../core/exhaust/shimmer';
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

it('spools main plumes and shimmer out completely at zero thrust, and lights back up with throttle (#2097)', () => {
	const setArray4 = vi.spyOn(ShaderMaterial.prototype, 'setArray4');
	const engine = new NullEngine();
	const scene = new Scene(engine);
	try {
		const exhaust = createExhaust(scene, BURNER);
		const parent = new TransformNode('fighter', scene);
		const burner = exhaust.craft('Veritech', parent, CRAFTS.veritech.nozzles, BURNER.veritech);
		const table = setArray4.mock.calls[0]![1];
		new FreeCamera('eye', new Vector3(0, 0, -30), scene);
		scene.render();

		// Cruise throttle lights the main nozzles and projects plumes for heat shimmer.
		burner.drive(thrustTarget(0.5, false), 1000);
		expect(table[0]).toBeGreaterThan(0); // main body length
		expect(table[2]).toBeGreaterThan(0); // main body brightness
		expect(table[6]).toBeGreaterThan(0); // main exit glow
		const litPlumes: ProjectedPlume[] = [];
		burner.project(scene, litPlumes);
		expect(litPlumes.length).toBeGreaterThan(0);

		// Spool down to 0% throttle: flame, exit glow, and projected shimmer all reach exact 0.
		for (let i = 0; i < 30; i++) burner.drive(0, 100);
		expect(table[0]).toBe(0);
		expect(table[2]).toBe(0);
		expect(table[6]).toBe(0);
		const darkPlumes: ProjectedPlume[] = [];
		burner.project(scene, darkPlumes);
		expect(darkPlumes).toHaveLength(0);

		// Ease throttle back up: main nozzles respond and light up again.
		burner.drive(thrustTarget(0.2, false), 1000);
		expect(table[0]).toBeGreaterThan(0);
		expect(table[2]).toBeGreaterThan(0);
		expect(table[6]).toBeGreaterThan(0);
	} finally {
		scene.dispose();
		engine.dispose();
	}
});

it('moves its nozzles where they are aimed, plume, jets and all (#2979)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	try {
		const parent = new TransformNode('pivot', scene);
		const { nozzles } = CRAFTS.veritech;
		const burner = createExhaust(scene, BURNER).craft('V', parent, nozzles, BURNER.veritech);
		burner.drive(1, 10_000);
		const jets = () => {
			const into: Jet[] = [];
			burner.jets(into, 0);
			return into;
		};
		const straight = jets();
		const up = nozzles.map((n) => ({
			...n,
			position: { ...n.position, y: n.position.y + 1 },
			direction: { x: 0, y: 1, z: 0 }
		}));
		for (const [aim, y] of [
			[up, 1],
			[nozzles, 0],
			[up, 1]
		] as const) {
			burner.aim(aim);
			expect(jets()[0]!.direction.y).toBeCloseTo(y);
			expect(burner.mesh.getVerticesData('axis')![1]).toBeCloseTo(y);
			expect(burner.mesh.getVerticesData('position')![1]).toBeCloseTo(aim[0]!.position.y);
		}
		expect(jets()).toHaveLength(straight.length);
	} finally {
		scene.dispose();
		engine.dispose();
	}
});
