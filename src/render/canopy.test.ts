import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { TransmissionHelper } from '@babylonjs/loaders/glTF/2.0/Extensions/transmissionHelper';
import { PBRMaterialLoadingAdapter } from '@babylonjs/loaders/glTF/2.0/pbrMaterialLoadingAdapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { confineRefraction, pickCanopy } from './canopy';

let engine: NullEngine;
let scene: Scene;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 0, -10), scene);
});

afterEach(() => engine.dispose());

function box(name: string): Mesh {
	const mesh = CreateBox(name, {}, scene);
	mesh.material = new PBRMaterial(name, scene);
	return mesh;
}

/** The fighter as the glTF loader leaves it: hull, a transmissive canopy, and its helper. */
async function fighterAndBackdrop() {
	const hull = box('hull');
	const canopy = box('canopy');
	const glass = canopy.material as PBRMaterial;
	glass.subSurface.isRefractionEnabled = true;
	glass.subSurface.refractionIntensity = 0.9;
	const earth = box('earth');
	// What KHR_materials_transmission does on load (ensureTransmissionHelper).
	const helper = new TransmissionHelper({}, scene);
	helper.addMaterialImpl({ materialClass: PBRMaterial, adapterClass: PBRMaterialLoadingAdapter });
	// The helper sorts meshes on the next tick (its _addMesh defers).
	await new Promise((resolve) => setTimeout(resolve, 0));
	return { hull, canopy, earth, helper };
}

/** How many times each mesh is drawn in one frame, over every pass. */
function drawsPerFrame(meshes: readonly Mesh[]): number[] {
	// The first frame compiles: the canopy and its target join from the second.
	scene.render();
	const counts = meshes.map(() => 0);
	const observers = meshes.map((mesh, i) => mesh.onBeforeRenderObservable.add(() => counts[i]!++));
	scene.render();
	observers.forEach((o, i) => meshes[i]!.onBeforeRenderObservable.remove(o));
	return counts;
}

describe('confineRefraction (#164)', () => {
	it('draws the rest of the scene once a frame, not again for the canopy', async () => {
		const { hull, canopy, earth } = await fighterAndBackdrop();
		// What the helper does left alone: every opaque mesh drawn twice.
		expect(drawsPerFrame([earth])).toEqual([2]);

		confineRefraction(scene, [hull, canopy]);

		expect(drawsPerFrame([earth, canopy])).toEqual([1, 1]);
	});

	it('still refracts the fighter itself through the canopy', async () => {
		const { hull, canopy, helper } = await fighterAndBackdrop();

		confineRefraction(scene, [hull, canopy]);

		const target = helper.getOpaqueTarget() as RenderTargetTexture;
		expect(target.renderList?.map((m) => m.name)).toEqual([hull.name]);
		expect(drawsPerFrame([hull])).toEqual([2]);
	});

	it('leaves the full pass alone under ?canopy=scene', () => {
		expect(pickCanopy('?canopy=scene')).toBe('scene');
		expect(pickCanopy('')).toBe('fighter');
		expect(pickCanopy('?canopy=nonsense')).toBe('fighter');
	});

	it('does nothing when no model asked for transmission', () => {
		const hull = box('hull');
		expect(() => confineRefraction(scene, [hull])).not.toThrow();
		expect(drawsPerFrame([hull])).toEqual([1]);
	});
});
