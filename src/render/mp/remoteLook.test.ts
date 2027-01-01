// The other player's Veritech looks like yours (#2237): lit by the same sun
// (no unlit colour painted over it) and casting on the road in the city's
// shadow pass at the budget that pass really runs with. remoteShadows.test
// gathered with an unlimited budget, where a whole Veritech always fits; the
// lite model (vermillion/battloid-lite) is 151k triangles, 105k of them in
// parts under the foes' part cap, and the pass takes whole foes only.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RemotePlayer } from '../../core/net/mp/client';
import { addFoeCaster } from '../casters';
import { gatherFoeCasters } from '../city/foeCasters';
import { FOE_BUDGET, FOE_BUDGET_LOW_POWER } from '../city/shadowMath';
import { craftAccentOf, RED_TRIM_PAINT } from '../craftAccent';
import { celCraft, isCraftCel, setCraftCel } from '../craftCel';
import { castingCopy, createRemoteCraft, createRemoteSeats, type CraftCopy } from './remoteCraft';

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

/** A part of `tris` triangles, `size` metres across, under `parent`. */
function part(name: string, tris: number, size: number, parent: TransformNode): Mesh {
	const mesh = new Mesh(name, scene);
	const h = size / 2;
	mesh.setVerticesData('position', [-h, 0, -h, h, 0, -h, 0, h, h]);
	mesh.setVerticesData('normal', [0, 1, 0, 0, 1, 0, 0, 1, 0]);
	mesh.setIndices(Array.from({ length: tris * 3 }, (_, i) => i % 3));
	mesh.parent = parent;
	return mesh;
}

/**
 * A Veritech as the lite model's part sizes run (95 parts, 151k triangles):
 * two parts over every cap, the wings and body in parts of 4k to 11k, and a
 * long tail of small ones.
 */
function veritech(at: number): CraftCopy {
	const root = new TransformNode('mp-craft', scene);
	root.position.set(at, 0, 0);
	const sizes = [27514, 18575, 10828, 10827, 6765, 5966, 5731, 4994, 4967, 4004];
	const meshes: AbstractMesh[] = sizes.map((tris, i) => part(`big ${i}`, tris, 6 - i * 0.3, root));
	for (let i = 0; i < 85; i++) meshes.push(part(`small ${i}`, 600, 0.8, root));
	return {
		root,
		meshes,
		dispose() {
			for (const m of meshes) m.dispose();
			root.dispose();
		}
	};
}

const FOCUS = { x: 0, y: 0, z: 0 };

describe("the other player's Veritech casts on the road at the city pass's budget (#2237)", () => {
	for (const [label, budget] of [
		['desktop', FOE_BUDGET],
		['low power', FOE_BUDGET_LOW_POWER]
	] as const)
		it(`${label}: its biggest parts are in the pass`, () => {
			const copy = castingCopy(scene, veritech(20));
			const casting = gatherFoeCasters(scene, FOCUS, budget, []);
			const own = casting.filter((m) => copy.meshes.includes(m));
			expect(own.length, 'parts of the remote Veritech drawn into the shadow pass').toBeGreaterThan(
				0
			);
			// Its wings and body: the largest parts the pass can draw.
			expect(own.map((m) => m.name)).toContain('big 2');
			const tris = own.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
			expect(tris).toBeLessThanOrEqual(budget);
		});

	it('a pod nearer the player still casts beside it', () => {
		const copy = castingCopy(scene, veritech(20));
		const podRoot = new TransformNode('pod', scene);
		const pod = part('pod', 7000, 4, podRoot);
		addFoeCaster(scene, [pod]);
		const casting = gatherFoeCasters(scene, FOCUS, FOE_BUDGET_LOW_POWER, []);
		expect(casting).toContain(pod);
		expect(casting.some((m) => copy.meshes.includes(m))).toBe(true);
	});

	it('two remote Veritechs both cast', () => {
		const a = castingCopy(scene, veritech(20));
		const b = castingCopy(scene, veritech(-20));
		const casting = gatherFoeCasters(scene, FOCUS, FOE_BUDGET, []);
		expect(casting.some((m) => a.meshes.includes(m))).toBe(true);
		expect(casting.some((m) => b.meshes.includes(m))).toBe(true);
	});
});

describe("the other player's Veritech is lit as yours is (#2237)", () => {
	const player = (colour: string): RemotePlayer => ({
		id: 2,
		name: 'P2',
		colour,
		pose: {
			tick: 1,
			body: 'craft',
			form: 'fighter',
			progress: 0,
			stand: 0,
			park: 0,
			x: 0,
			y: 0,
			z: 0,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		}
	});
	/**
	 * Copies sharing PBR paints as `vermillion/battloid-lite` does: one vertex-coloured
	 * hull material (carrying white armour and yellow accents) plus a textured decal.
	 */
	function maker() {
		const paint = new PBRMaterial('Aircraft_BASE_color.010', scene);
		paint.albedoColor = Color3.White();
		const decal = new PBRMaterial('housing2.004_5', scene);
		decal.albedoColor = Color3.White();
		decal.albedoTexture = new Texture(null, scene);
		const made: CraftCopy[] = [];
		const make = (): CraftCopy => {
			const root = new TransformNode('mp-craft', scene);
			const hull = part('hull', 12, 4, root);
			hull.setVerticesData(
				VertexBuffer.ColorKind,
				[0.839, 0.745, 0.01, 1, 0.8, 0.8, 0.8, 1, 0.013, 0.013, 0.013, 1]
			);
			hull.material = paint;
			const mark = part('mark', 4, 1, root);
			mark.material = decal;
			const copy = { root, meshes: [hull, mark], dispose: () => root.dispose() };
			made.push(copy);
			return copy;
		};
		return { paint, decal, made, make };
	}

	it('paints no unlit colour over its armour', () => {
		const { made, make } = maker();
		createRemoteCraft(make).update([player('#8a4fd6')]);
		expect(made[0]!.meshes[0]!.renderOverlay).toBeFalsy();
	});

	it('recolours the white and red one’s red trim to the seat colour, though its paint is a copy’s own (#4282)', () => {
		const { made, make } = maker();
		const sheet = new PBRMaterial(RED_TRIM_PAINT, scene);
		sheet.albedoTexture = new Texture(null, scene);
		const view = createRemoteCraft(() => {
			const copy = make();
			for (const m of copy.meshes) m.material = sheet;
			return copy;
		});
		view.update([player('#2f6fe0')]);
		const worn = made[0]!.meshes[0]!.material as PBRMaterial;
		expect(worn).not.toBe(sheet);
		expect(craftAccentOf(worn)).toBe('#2f6fe0');
		expect(craftAccentOf(sheet)).toBeNull();
	});

	it('recolours only its yellow accents to the seat colour, preserving the rest of the paint scheme (#3649)', () => {
		const { paint, decal, made, make } = maker();
		const view = createRemoteCraft(make);
		view.update([player('#2f6fe0')]);
		const [hull, mark] = made[0]!.meshes;
		const worn = hull!.material as PBRMaterial;
		const wornMark = mark!.material as PBRMaterial;
		expect(worn).toBeInstanceOf(PBRMaterial);
		expect(worn).not.toBe(paint);
		// Shared container materials and base white paint stay untouched (no whole-hull tint).
		expect(paint.albedoColor.equals(Color3.White())).toBe(true);
		expect(craftAccentOf(paint)).toBeNull();
		expect(worn.albedoColor.equals(Color3.White())).toBe(true);
		expect(craftAccentOf(worn)).toBe('#2f6fe0');
		// Textured markings keep their own paint without accent replacement.
		expect(craftAccentOf(wornMark)).toBeNull();
		expect(craftAccentOf(decal)).toBeNull();
		// Gone with the copy.
		view.dispose();
		expect(scene.materials).not.toContain(worn);
	});

	it('is in the same cel bands as yours (#2839), its glass left clear', () => {
		const { paint, made, make } = maker();
		const glass = new PBRMaterial('Window', scene);
		glass.alpha = 0.25;
		const view = createRemoteCraft(() => {
			const copy = make();
			const canopy = part('canopy', 12, 1, copy.root);
			canopy.material = glass;
			return { ...copy, meshes: [...copy.meshes, canopy] };
		});
		view.update([player('#2f6fe0')]);
		const [hull, canopy] = scene.meshes.filter((m) => ['hull', 'canopy'].includes(m.name));
		const worn = hull!.material as PBRMaterial;
		expect(made).toHaveLength(1);
		expect(isCraftCel(worn), 'the remote hull is in cel bands').toBe(true);
		expect(isCraftCel(canopy!.material)).toBe(false);
		expect(craftAccentOf(canopy!.material)).toBeNull();
		// The one shader yours wears: same plugin, same code.
		const own = new PBRMaterial('own', scene);
		const mine = part('mine', 12, 4, new TransformNode('own', scene));
		mine.material = own;
		celCraft([mine]);
		const code = (m: PBRMaterial) =>
			m.pluginManager!.getPlugin('CraftCel')!.getCustomCode('fragment');
		expect(code(worn)).toEqual(code(own));
		// The bands preserve its accent colour, its white base, and the paint it shares.
		expect(craftAccentOf(worn)).toBe('#2f6fe0');
		expect(worn.albedoColor.equals(Color3.White())).toBe(true);
		expect(paint.albedoColor.equals(Color3.White())).toBe(true);
	});

	it('keeps its bands and accent colour parked, after a transform and in a new colour (#2839, #3649)', () => {
		const { make } = maker();
		const view = createRemoteSeats({ craft: make, pilot: make });
		const hulls = () => scene.meshes.filter((m) => m.name === 'hull' && !m.isDisposed());
		const at = player('#2f6fe0');
		view.update([{ ...at, pose: { ...at.pose, form: 'battloid', progress: 1, stand: 1 } }]);
		expect(hulls().map((m) => isCraftCel(m.material))).toEqual([true]);
		expect(hulls().map((m) => craftAccentOf(m.material))).toEqual(['#2f6fe0']);
		view.update([player('#8a4fd6')]);
		expect(hulls().map((m) => isCraftCel(m.material))).toEqual([true]);
		expect(hulls().map((m) => craftAccentOf(m.material))).toEqual(['#8a4fd6']);
		const spot = at.pose;
		view.update([{ ...at, pose: { ...at.pose, body: 'pilot', parked: spot } }]);
		expect(hulls().map((m) => isCraftCel(m.material))).toEqual([true, true]);
		expect(hulls().map((m) => craftAccentOf(m.material))).toEqual(['#2f6fe0', '#2f6fe0']);
	});

	it('?craftcel=off leaves it smooth, as yours', () => {
		const worn = [true, false].map((on) => {
			setCraftCel(scene, on);
			const { made, make } = maker();
			createRemoteCraft(make).update([player('#2f6fe0')]);
			return isCraftCel(made[0]!.meshes[0]!.material);
		});
		expect(worn).toEqual([true, false]);
	});
});
