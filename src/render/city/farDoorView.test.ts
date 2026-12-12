import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { streetDoorsOf, walkDoor, type StreetDoor } from '../../core/city/interior';
import { macrossCity } from '../../core/city/levels';
import { shutterKey } from '../../core/city/shutters';
import { WORLD_GROUP } from '../groups';
import { createFarDoorView, FAR_DOOR_FRAGMENT } from './farDoorView';
import { CITY_LOOK } from './looks';
import { createShutterView } from './shutterView';

const layout = macrossCity(5);

describe('every building’s street doors from the Veritech (#923)', () => {
	let engine: NullEngine;
	let scene: Scene;
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		// A Veritech's height over the middle of the city.
		new FreeCamera('eye', new Vector3(0, 60, 0), scene);
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
	});

	/** Frames until every building's doors are planned. */
	function built() {
		const view = createFarDoorView(scene, layout, CITY_LOOK);
		for (let i = 0; i < 2000 && view.said().pending; i++) scene.render();
		expect(view.said().pending).toBe(0);
		return view;
	}

	const positionsOf = (name: string) =>
		scene.getMeshByName(name)!.getVerticesData(VertexBuffer.PositionKind)!;

	it('draws every door in one mesh, each where the near shutter stands in its doorway, shut', () => {
		const view = built();
		const { doors, drawn } = view.said();
		expect(doors).toBeGreaterThan(1000);
		expect(drawn).toBe(doors);
		const mesh = scene.getMeshByName('Far doors')!;
		expect(mesh.isEnabled()).toBe(true);
		expect(mesh.getTotalIndices()).toBe(doors * 12);
		// The near shutter, shut, in the same doorway: the same eight corners.
		const far = positionsOf('Far doors');
		const near = createShutterView(scene, 1);
		for (const i of [0, Math.floor(doors / 2), doors - 1]) {
			const door = farDoor(far, i);
			const shutter = nearOne(near, i);
			// Float32 rounding of two separately built meshes: equal to well under a millimetre.
			expect(door).toHaveLength(shutter.length);
			door.forEach((v, k) => expect(v).toBeCloseTo(shutter[k]!, 3));
		}
		near.dispose();

		function farDoor(p: ArrayLike<number>, i: number) {
			return [...Array.prototype.slice.call(p, i * 24, i * 24 + 24)].map(
				(v: number) => +v.toFixed(4)
			);
		}
		function nearOne(v: ReturnType<typeof createShutterView>, i: number) {
			const d = doorAt(i);
			v.frame([{ key: shutterKey(d), door: d, open: 0, alpha: 1 }]);
			return farDoor(positionsOf('Shutters'), 0);
		}
		function doorAt(i: number) {
			// The plan's own order: the i-th door's quads are vertices 8i..8i+7.
			const p = Array.prototype.slice.call(far, i * 24, i * 24 + 24) as number[];
			const all = layoutDoors();
			const hit = all.find(
				(d) =>
					Math.abs(d.y0 - p[1]!) < 1e-4 &&
					Math.abs(d.y1 - p[7]!) < 1e-4 &&
					Math.abs(d.a[0] + d.out[0] * 0.04 - p[0]!) < 1e-4 &&
					Math.abs(d.a[1] + d.out[1] * 0.04 - p[2]!) < 1e-4
			);
			expect(hit).toBeDefined();
			return hit!;
		}
	});

	it('leaves out the doorways the near shutters draw, and a fallen building’s, until a new run', () => {
		const view = built();
		const { doors } = view.said();
		const mesh = scene.getMeshByName('Far doors')!;
		const drawnOf = () => view.said().drawn;
		const first = layoutDoors()[0]!;
		view.near(new Set([shutterKey(first)]));
		expect(drawnOf()).toBe(doors - 1);
		view.near(new Set());
		expect(drawnOf()).toBe(doors);
		const id = layout.buildings.findIndex((_, k) => layoutDoorsOf(k).length >= 2);
		view.fell(id);
		expect(drawnOf()).toBe(doors - layoutDoorsOf(id).length);
		view.stand();
		expect(drawnOf()).toBe(doors);
		expect(mesh.getTotalIndices()).toBe(doors * 12);
		view.dispose();
		expect(scene.getMeshByName('Far doors')).toBeNull();
	});

	it('is a regular door: no highlight, outline, glow or overlay, the leaf’s own colour hazed like the city', () => {
		built();
		const mesh = scene.getMeshByName('Far doors')!;
		expect(mesh.renderOutline).toBeFalsy();
		expect(mesh.renderOverlay).toBeFalsy();
		expect(mesh.edgesRenderer).toBeFalsy();
		expect(mesh.renderingGroupId).toBe(WORLD_GROUP);
		expect(scene.effectLayers ?? []).toEqual([]);
		const material = mesh.material as ShaderMaterial;
		expect(material.getClassName()).toBe('ShaderMaterial');
		// Its colour is the leaf texel, mixed only toward the city's haze: nothing added, no tint.
		expect(material.options.uniforms.sort()).toEqual(
			['eye', 'haze', 'hazeRange', 'viewProjection', 'world'].sort()
		);
		expect(material.options.samplers).toEqual(['leaf']);
		expect(FAR_DOOR_FRAGMENT).toContain('gl_FragColor = vec4(mix(c.rgb, haze, h), c.a);');
		expect(FAR_DOOR_FRAGMENT).not.toMatch(/emissive|glow|outline|pulse|time/i);
	});
});

const cache = new Map<number, StreetDoor[]>();
function layoutDoorsOf(id: number): StreetDoor[] {
	let d = cache.get(id);
	if (!d) cache.set(id, (d = streetDoorsOf(layout, id).filter(walkDoor)));
	return d;
}
let every: StreetDoor[] | null = null;
function layoutDoors(): StreetDoor[] {
	return (every ??= layout.buildings.flatMap((_, id) => layoutDoorsOf(id)));
}
