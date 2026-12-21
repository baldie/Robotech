// The other player's body casts a shadow (#1645), and never at the local
// pilot's expense (#1620): a remote Veritech or pilot copy registers as a
// remote caster (casters.ts) that the city's shadow pass gathers with the
// foes (city/foeCasters.ts), the Veritech also reaching the sun's cascades;
// a remote pilot loads its own model and leaves the local pilot's preload
// and shadow slot alone.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pilotCaster, remoteCasters, setPilotCaster, type PilotCaster } from '../casters';
import { gatherFoeCasters } from '../city/foeCasters';
import { CITY_LOOK } from '../city/looks';
import { createPilotView, preloadPilot } from '../city/pilotView';
import { castingCopy, type CraftCopy } from './remoteCraft';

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

const load = vi.hoisted(() => ({ calls: 0 }));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => {
		load.calls++;
		return fakePilot(scene);
	}
}));

const FOCUS = { x: 0, y: 0, z: 0 };
/** What the city's shadow pass would draw this frame, the foes and remote bodies together. */
const gathered = (scene: Scene): AbstractMesh[] => gatherFoeCasters(scene, FOCUS, 1e9, []);
const pose = { x: 3, y: 0, z: 4, facing: 0, stride: 0, gait: 0 };

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	load.calls = 0;
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 2, -10), scene);
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

/** A local pilot already casting in the scene's one slot. */
function localPilot(): PilotCaster {
	const local: PilotCaster = { meshes: [], x: 0, y: 0, z: 0, pose: 1 };
	setPilotCaster(scene, local);
	return local;
}

describe("the other player's Veritech casts (#1645)", () => {
	function veritech(): CraftCopy {
		const root = new TransformNode('mp-craft', scene);
		const meshes = [0, 1].map((i) => {
			const part = CreateBox(`mp-hull ${i}`, { size: 4 }, scene);
			part.parent = root;
			return part;
		});
		return {
			root,
			meshes,
			dispose() {
				for (const m of meshes) m.dispose();
				root.dispose();
			}
		};
	}

	it("registers in the sun's cascades and the city's shadow pass", () => {
		const shade = vi.fn();
		const copy = castingCopy(scene, veritech(), shade);
		expect(shade).toHaveBeenCalledWith(copy.meshes);
		expect(remoteCasters(scene).size).toBe(1);
		const casting = gathered(scene);
		for (const mesh of copy.meshes) expect(casting, mesh.name).toContain(mesh);
	});

	it("leaves the city's pass when removed, and the local pilot's shadow stays", () => {
		const local = localPilot();
		const copy = castingCopy(scene, veritech());
		const meshes = [...copy.meshes];
		expect(gathered(scene).length).toBeGreaterThan(0);
		copy.dispose();
		expect(remoteCasters(scene).size).toBe(0);
		for (const mesh of meshes) expect(gathered(scene)).not.toContain(mesh);
		expect(pilotCaster(scene)).toBe(local);
	});

	it('registers a sun shadow stand-in under its root and disposes it when removed (#2171)', () => {
		const shade = vi.fn();
		const dropStandIn = vi.fn();
		const standIn = vi.fn(() => dropStandIn);
		const copy = castingCopy(scene, veritech(), shade, standIn);
		expect(shade).toHaveBeenCalledWith(copy.meshes);
		expect(standIn).toHaveBeenCalledWith(copy.meshes, copy.root);
		expect(dropStandIn).not.toHaveBeenCalled();
		copy.dispose();
		expect(dropStandIn).toHaveBeenCalledTimes(1);
	});
});

describe("the other player's pilot casts (#1645)", () => {
	it('registers as a remote caster, cast once shown, never in the local pilot’s slot', async () => {
		const local = localPilot();
		const view = createPilotView(scene, CITY_LOOK, 'trellis', { remote: true });
		await view.ready;
		expect(remoteCasters(scene).size).toBe(1);
		const [caster] = [...remoteCasters(scene)];
		expect(caster!.meshes.size).toBeGreaterThan(0);
		// Hidden (not yet placed), it draws nothing in the pass.
		expect(gathered(scene).length).toBe(0);
		view.show(pose);
		const casting = gathered(scene);
		for (const mesh of caster!.meshes) expect(casting, mesh.name).toContain(mesh);
		expect(pilotCaster(scene)).toBe(local);
		view.dispose();
	});

	it('removing it takes only its own meshes, and leaves the local pilot’s shadow in place', async () => {
		const local = localPilot();
		const view = createPilotView(scene, CITY_LOOK, 'trellis', { remote: true });
		await view.ready;
		view.show(pose);
		expect(gathered(scene).length).toBeGreaterThan(0);
		view.dispose();
		expect(remoteCasters(scene).size).toBe(0);
		expect(gathered(scene)).toEqual([]);
		expect(pilotCaster(scene)).toBe(local);
	});
});

describe("the other player's pilot reaches the pilot's fine map (#2344)", () => {
	it('stands on its caster where shown, posed, and leaves it when hidden', async () => {
		const view = createPilotView(scene, CITY_LOOK, 'trellis', { remote: true });
		await view.ready;
		const [caster] = [...remoteCasters(scene)];
		expect(caster!.pilot).toBeNull();
		view.show(pose);
		const shown = caster!.pilot;
		expect(shown).toMatchObject({ x: pose.x, y: pose.y, z: pose.z });
		expect(shown!.meshes.length).toBeGreaterThan(0);
		for (const mesh of shown!.meshes) expect(caster!.meshes.has(mesh)).toBe(true);
		// Turned: a new pose, so the map draws it again.
		view.show({ ...pose, facing: 1 });
		expect(caster!.pilot!.pose).not.toBe(shown!.pose);
		view.show(null);
		expect(caster!.pilot).toBeNull();
		view.dispose();
	});
});

describe('a remote pilot never costs the local one (#1620)', () => {
	it('loads its own model, leaving the preload for the local pilot', async () => {
		preloadPilot(scene);
		expect(load.calls).toBe(1);
		const remote = createPilotView(scene, CITY_LOOK, 'trellis', { remote: true });
		expect(load.calls).toBe(2);
		// The local pilot gets out after: its model is already on the way.
		const own = createPilotView(scene, CITY_LOOK, 'trellis');
		expect(load.calls).toBe(2);
		await Promise.all([remote.ready, own.ready]);
		remote.dispose();
		own.dispose();
	});

	it('a view made without a shadow, removed, leaves the local pilot’s shadow', async () => {
		const local = localPilot();
		const quiet = createPilotView(scene, CITY_LOOK, 'trellis', { shadow: false });
		await quiet.ready;
		quiet.show(pose);
		quiet.dispose();
		expect(pilotCaster(scene)).toBe(local);
	});
});
