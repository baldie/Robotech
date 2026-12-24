// The other player's pilot wears their seat colour (#1737): the radar dot and
// name tag were blue (#1592) while the pilot's helmet stripe stayed red,
// because the remote pilot view was made without a livery (#1578).
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CarRide, Pose } from '../../core/net/mp/messages';
import { liveryShift } from '../../core/livery/livery';
import { remoteCasters } from '../casters';
import { createRemotePilot } from './remotePilot';

/** A skinned pilot as the glTF loader gives it: a root and one weighted part. */
function fakePilot(scene: Scene): AssetContainer {
	const container = new AssetContainer(scene);
	const top = new Mesh('__root__', scene);
	const part = CreateBox('suit part', { size: 1 }, scene);
	const n = part.getTotalVertices();
	part.setVerticesData('matricesIndices', new Array<number>(n * 4).fill(0), false, 4);
	part.setVerticesData(
		'matricesWeights',
		Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
		false,
		4
	);
	part.material = new StandardMaterial('suit', scene);
	part.parent = top;
	for (const mesh of [top, part]) {
		scene.removeMesh(mesh);
		container.meshes.push(mesh);
	}
	return container;
}

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => fakePilot(scene)
}));

/** What a pilot material was built with: its defines and its livery shift. */
function paint(m: ShaderMaterial): { defines: string[]; shift: number | undefined } {
	const raw = m as unknown as { options: { defines: string[] }; _floats: Record<string, number> };
	return { defines: raw.options.defines, shift: raw._floats['liveryShift'] };
}

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 2, -10), scene);
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

describe("the other player's pilot in their colour (#1737)", () => {
	it('a remote player whose colour is blue draws a pilot whose stripe is turned to blue', async () => {
		const copy = createRemotePilot(scene, '#2f6fe0');
		await copy.view.ready;
		expect(copy.view.materials.size).toBeGreaterThan(0);
		for (const m of copy.view.materials.values()) {
			const { defines, shift } = paint(m);
			expect(defines).toContain('#define LIVERY');
			expect(shift).toBeCloseTo(liveryShift('blue') / 360, 9);
		}
		copy.dispose();
		// A red seat draws the pilot exactly as today: no livery added.
		const red = createRemotePilot(scene, '#d8322c');
		await red.view.ready;
		for (const m of red.view.materials.values())
			expect(paint(m).defines).not.toContain('#define LIVERY');
		red.dispose();
	});

	it('lays a contact shadow under the feet, as the local pilot has, on any ground (#1737)', async () => {
		const copy = createRemotePilot(scene, '#2f6fe0');
		await copy.view.ready;
		// Still a remote view (#1620, #1645): its own caster, never the local pilot's slot.
		expect(remoteCasters(scene).size).toBe(1);
		const contact = scene.meshes.find((m) => m.name === 'Pilot contact shadow');
		expect(contact).toBeDefined();
		expect(contact!.isEnabled()).toBe(false);
		copy.place?.({
			tick: 1,
			body: 'pilot',
			form: 'fighter',
			progress: 0,
			stand: 0,
			park: 0,
			x: 3,
			y: 0.25,
			z: 4,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		});
		expect(contact!.isEnabled()).toBe(true);
		expect(contact!.position.x).toBe(3);
		expect(contact!.position.z).toBe(4);
		expect(contact!.position.y).toBeGreaterThanOrEqual(0.25);
		expect(contact!.position.y).toBeLessThan(0.3);
		copy.dispose();
		expect(remoteCasters(scene).size).toBe(0);
	});
});

describe("the other player's contact shadow in a jump (#3003)", () => {
	it('is gone while they are in the air and back on landing, and the cast shadow follows them throughout', async () => {
		const copy = createRemotePilot(scene, '#2f6fe0');
		await copy.view.ready;
		const contact = scene.meshes.find((m) => m.name === 'Pilot contact shadow')!;
		const [caster] = [...remoteCasters(scene)];
		const place = (tick: number, y: number, stance?: 'air') => {
			copy.place?.({
				tick,
				body: 'pilot',
				form: 'fighter',
				progress: 0,
				stand: 0,
				park: 0,
				x: 3,
				y,
				z: 4,
				qx: 0,
				qy: 0,
				qz: 0,
				qw: 1,
				...(stance ? { stance } : {})
			});
			// The world's own shadow: the body stands on its caster wherever it is drawn.
			expect(caster!.pilot).toMatchObject({ x: 3, y, z: 4 });
			expect(caster!.pilot!.meshes.length).toBeGreaterThan(0);
			return contact.isEnabled();
		};
		expect(place(0, 0.25)).toBe(true);
		expect(place(6, 0.8, 'air')).toBe(false);
		expect(place(12, 1.3, 'air')).toBe(false);
		expect(place(18, 0.8, 'air')).toBe(false);
		// Landed, then standing.
		place(24, 0.25);
		expect(place(25, 0.25)).toBe(true);
		expect(contact.position.y).toBeLessThan(0.3);
		copy.dispose();
	});
});

describe("the other player's pilot's legs (#2348)", () => {
	it('walking poses draw a moving stride and gait, never a pilot standing still', async () => {
		const copy = createRemotePilot(scene, '#2f6fe0');
		await copy.view.ready;
		const show = vi.spyOn(copy.view, 'show');
		for (let tick = 0; tick <= 60; tick++)
			copy.place?.({
				tick,
				body: 'pilot',
				form: 'fighter',
				progress: 0,
				stand: 0,
				park: 0,
				x: 0,
				y: 0,
				z: (5 * tick) / 60,
				qx: 0,
				qy: 0,
				qz: 0,
				qw: 1
			});
		const last = show.mock.calls.at(-1)![0]!;
		expect(last.stride).toBeGreaterThan(1);
		expect(last.gait).toBeGreaterThan(0.5);
		copy.dispose();
	});
});

describe("the other player's pilot in a car (#2489)", () => {
	const at = (tick: number, car?: CarRide): Pose => ({
		tick,
		body: 'pilot',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x: 10,
		y: 1,
		z: (20 * tick) / 60,
		qx: 0,
		qy: 0,
		qz: 0,
		qw: 1,
		...(car ? { car } : {})
	});
	const ride: CarRide = {
		key: 7,
		seat: 'driver',
		pitch: 0,
		roll: 0,
		lift: 0,
		health: 3,
		dead: false,
		blown: false
	};

	it('sits in its seat while driven, legs still, and is on its feet once out', async () => {
		const copy = createRemotePilot(scene, '#2f6fe0', (car) =>
			car.key === 7 ? { seat: car.seat, right: -0.25, up: 0.2, ahead: -0.1 } : null
		);
		await copy.view.ready;
		const show = vi.spyOn(copy.view, 'show');
		const last = () => show.mock.calls.at(-1)![0]!;
		for (let tick = 0; tick <= 30; tick++) copy.place?.(at(tick, ride));
		expect(last().seat).toBe('driver');
		expect(last().x).toBeCloseTo(9.75, 6);
		expect(last().y).toBeCloseTo(1.2, 6);
		expect(last().z).toBeCloseTo(9.9, 6);
		expect(last().gait).toBe(0);
		copy.place?.({ ...at(31), z: 10 });
		expect(last().seat).toBeUndefined();
		// Back on its feet, not carrying the car's 20 m/s into a run.
		expect(last().gait).toBe(0);
		copy.dispose();
	});
});
