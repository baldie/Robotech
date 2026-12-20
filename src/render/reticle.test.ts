import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { RenderingGroup } from '@babylonjs/core/Rendering/renderingGroup';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { reticleShows } from '../core/gun/reticleDepth';
import { WORLD_GROUP } from './groups';
import { CRAFT_BIT, createReticleView, markCraft } from './reticle';
import { CITY_SMOKE_LOOK, createSmokeView } from './smokeView';
import { hasStencil } from './stencil';

let engine: NullEngine;
let scene: Scene;
let camera: FreeCamera;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	camera = new FreeCamera('chase', new Vector3(0, 10, -20), scene);
	camera.setTarget(new Vector3(0, 10, 0));
});
afterEach(() => engine.dispose());

/** A craft of two opaque parts and a glass one, each with its own material. */
function craft() {
	const parts = ['hull', 'arm', 'canopy'].map((name) => {
		const mesh = CreateBox(name, { size: 2 }, scene);
		mesh.material = new StandardMaterial(name, scene);
		return mesh;
	});
	parts[2]!.material!.alpha = 0.4;
	return parts;
}

describe("the craft's stencil bit (#983)", () => {
	it('every opaque part writes the bit where it draws; the glass writes none', () => {
		const parts = craft();
		markCraft(parts);
		for (const part of parts.slice(0, 2)) {
			const s = part.material!.stencil;
			expect(s.enabled).toBe(true);
			expect(s.func).toBe(Constants.ALWAYS);
			expect(s.funcRef).toBe(CRAFT_BIT);
			expect(s.mask).toBe(CRAFT_BIT);
			expect(s.opStencilDepthPass).toBe(Constants.REPLACE);
			// Hidden behind a building, a part marks nothing there.
			expect(s.opDepthFail).toBe(Constants.KEEP);
		}
		expect(parts[2]!.material!.stencil.enabled).toBe(false);
	});

	it("is not the breach hole's bit (#195): neither reads the other", () => {
		expect(CRAFT_BIT & 1).toBe(0);
	});

	it('the city draws through the stencil: a NullEngine has one', () => {
		expect(hasStencil(scene)).toBe(true);
	});
});

describe('the reticle in the world (#983)', () => {
	it('is two passes in the world group, drawn last, hidden until placed', () => {
		const view = createReticleView(scene, camera);
		for (const mesh of view.meshes) {
			expect(mesh.renderingGroupId).toBe(WORLD_GROUP);
			expect(mesh.isEnabled(false)).toBe(false);
			expect(mesh.alphaIndex).toBeGreaterThan(1e6);
			expect(mesh.material!.needAlphaBlending()).toBe(true);
			expect(mesh.material!.disableDepthWrite).toBe(true);
			// It writes no stencil of its own.
			expect(mesh.material!.stencil.mask).toBe(0);
		}
	});

	it('sorts after default-alphaIndex transparent meshes such as smoke plumes (#2164)', () => {
		const view = createReticleView(scene, camera);
		const smoke = createSmokeView(scene, 'plume', 4, {
			...CITY_SMOKE_LOOK,
			key: [0, 1, 0],
			haze: [0.5, 0.5, 0.6],
			hazeRange: [100, 500, 0.5]
		});
		const smokeSub = smoke.mesh.subMeshes[0]!;
		smokeSub._alphaIndex = smoke.mesh.alphaIndex;
		for (const mesh of view.meshes) {
			expect(mesh.alphaIndex).toBeGreaterThan(smoke.mesh.alphaIndex);
			const reticleSub = mesh.subMeshes[0]!;
			reticleSub._alphaIndex = mesh.alphaIndex;
			expect(RenderingGroup.defaultTransparentSortCompare(reticleSub, smokeSub)).toBe(1);
			expect(RenderingGroup.defaultTransparentSortCompare(smokeSub, reticleSub)).toBe(-1);
		}
	});

	it("over the craft's pixels it is depth-tested; elsewhere never", () => {
		const [over, off] = createReticleView(scene, camera).meshes;
		const o = over.material as ShaderMaterial;
		const f = off.material as ShaderMaterial;
		expect(o.stencil.func).toBe(Constants.EQUAL);
		expect(o.stencil.funcMask).toBe(CRAFT_BIT);
		expect(o.depthFunction).toBe(Constants.LEQUAL);
		expect(f.stencil.func).toBe(Constants.NOTEQUAL);
		expect(f.stencil.funcMask).toBe(CRAFT_BIT);
		expect(f.depthFunction).toBe(Constants.ALWAYS);
	});

	it('LEQUAL is the rule: hidden where the craft is nearer, shown where it is farther', () => {
		// The GPU's test over a craft pixel, as core/gun/reticleDepth states it.
		const lequal = (reticle: number, craft: number) => reticle <= craft;
		for (const [reticle, craft] of [
			[200, 14],
			[14, 14],
			[6, 14],
			[900, 9]
		] as const)
			expect(lequal(reticle, craft)).toBe(reticleShows(reticle, craft));
	});

	it('placed, it sits at the aim on the screen, the given depth ahead, its size on the screen fixed', () => {
		const view = createReticleView(scene, camera);
		const at = { x: 0.1, y: -0.05 };
		for (const depth of [12, 300]) {
			view.place(at, 0.03, depth);
			scene.render();
			for (const mesh of view.meshes) expect(mesh.isEnabled(false)).toBe(true);
			// Every vertex projects inside the brackets' box round the aim, at that depth.
			const p = view.meshes[0].getVerticesData(VertexBuffer.PositionKind)!;
			const v = new Vector3();
			const viewM = camera.getViewMatrix();
			for (let i = 0; i < p.length; i += 3) {
				Vector3.TransformCoordinatesFromFloatsToRef(p[i]!, p[i + 1]!, p[i + 2]!, viewM, v);
				expect(v.z).toBeCloseTo(depth, 3);
				expect(Math.abs(v.x / v.z - at.x)).toBeLessThanOrEqual(0.03 + 1e-6);
				expect(Math.abs(v.y / v.z - at.y)).toBeLessThanOrEqual(0.03 + 1e-6);
			}
			// Both passes draw the same brackets.
			expect([...view.meshes[1].getVerticesData(VertexBuffer.PositionKind)!]).toEqual([...p]);
		}
		view.hide();
		for (const mesh of view.meshes) expect(mesh.isEnabled(false)).toBe(false);
	});
});
