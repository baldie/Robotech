import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CANOPY_OPEN, createCockpitView, GLASS_NODE, PILOT_NODES } from './cockpit';
import { stanceAmount } from './transform';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

function hero() {
	const pilot = PILOT_NODES.map((name) => MeshBuilder.CreateBox(name, { size: 0.5 }, scene));
	// A canopy 3 m long (nose is -z), 1 m wide, 1 m high.
	const glass = MeshBuilder.CreateBox(GLASS_NODE, { width: 1, height: 1, depth: 3 }, scene);
	const other = MeshBuilder.CreateBox('Object_1', { size: 1 }, scene);
	return { pilot, glass, meshes: [other, glass, ...pilot] };
}

describe('the cockpit (#398)', () => {
	it('is null on a kit whose canopy and pilot are folded into the airframe', () => {
		const other = MeshBuilder.CreateBox('Object_1', { size: 1 }, scene);
		expect(createCockpitView([other])).toBeNull();
	});

	it('seats the pilot and shuts the canopy to begin with', () => {
		const { pilot, meshes } = hero();
		createCockpitView(meshes)!.pose(0, true);
		for (const mesh of pilot) expect(mesh.isEnabled()).toBe(true);
	});

	it('empties the seat while the pilot is out, and fills it again when they are back in', () => {
		const { pilot, meshes } = hero();
		const view = createCockpitView(meshes)!;
		view.pose(0.5, false);
		for (const mesh of pilot) expect(mesh.isEnabled()).toBe(false);
		view.pose(1, false);
		for (const mesh of pilot) expect(mesh.isEnabled()).toBe(false);
		view.pose(0.5, true);
		for (const mesh of pilot) expect(mesh.isEnabled()).toBe(true);
	});

	it('swings the glass up on its rear edge and brings it home shut', () => {
		const { glass, meshes } = hero();
		const view = createCockpitView(meshes)!;
		// Front (nose, -z) and rear (+z) top corners in the mesh's own frame.
		const front = new Vector3(0, 0.5, -1.5);
		const rear = new Vector3(0, 0.5, 1.5);
		const place = (p: Vector3) => {
			glass.computeWorldMatrix(true);
			return Vector3.TransformCoordinates(p, glass.getWorldMatrix());
		};
		const shutFront = place(front);
		view.pose(1, false);
		expect(CANOPY_OPEN).toBeGreaterThan(0.8);
		// The front lifts a long way; the rear edge stays on the hinge.
		expect(place(front).y).toBeGreaterThan(shutFront.y + 1.5);
		expect(place(new Vector3(0, -0.5, 1.5)).y).toBeCloseTo(-0.5, 5);
		expect(place(new Vector3(0, -0.5, 1.5)).z).toBeCloseTo(1.5, 5);
		void rear;
		view.pose(0, true);
		const home = place(front);
		expect(home.y).toBeCloseTo(shutFront.y, 6);
		expect(home.z).toBeCloseTo(shutFront.z, 6);
	});
});

describe('the standing pose’s blend (#398)', () => {
	it('is eased from nothing to all of it with the park, and only on the Guardian pose', () => {
		expect(stanceAmount(0, 0)).toBe(0);
		expect(stanceAmount(0, 1)).toBe(1);
		expect(stanceAmount(0, 0.5)).toBeCloseTo(0.5, 9);
		expect(stanceAmount(0, 0.25)).toBeLessThan(0.25);
		expect(stanceAmount(0, 2)).toBe(1);
		// Battloid has its own stance in the clip: untouched.
		expect(stanceAmount(0.01, 1)).toBe(0);
		expect(stanceAmount(1, 1)).toBe(0);
	});
});
