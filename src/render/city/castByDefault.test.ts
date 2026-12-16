// Every kit item casts by default (#1650): an InstanceSet gives each item a
// shadow stand-in with the city's rig whatever its kit, unless the set says
// why not, and the stand-in follows the placements a later `replace` gives
// (the beacon and the Destroid are placed fresh each frame, strikeView.ts).
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { castReachOf } from '../../core/city/budget';
import type { ItemRef } from '../../core/city/kits';
import { auditShadows, shadowOptOut } from '../shadowPolicy';
import { InstanceSet, type KitItems, type InstanceSetOptions } from './kitView';
import { CITY_LOOK } from './looks';

const rig = vi.hoisted(() => ({ lowPower: false, cast: [] as Mesh[] }));

vi.mock('./shadowRig', () => ({
	rigOf: () => ({
		mode: 'full',
		castReach: (kit: string) => castReachOf(kit, rig.lowPower),
		cast: (meshes: readonly Mesh[]) => rig.cast.push(...meshes),
		receive: () => {}
	})
}));

const BEACON = 'beacon/beacon' as ItemRef;
const TOTE = 'boxes/tote' as ItemRef;

const setup = (lowPower = false) => {
	rig.lowPower = lowPower;
	rig.cast.length = 0;
	const scene = new Scene(new NullEngine());
	const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
	const sources: KitItems = new Map(
		[BEACON, TOTE].map((item) => {
			const box = CreateBox(item, { size: 1 }, scene);
			box.setEnabled(false);
			return [item, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }];
		})
	);
	const at = (item: ItemRef, x: number) => ({ item, x, y: 0, z: 4, yaw: 0, scale: 1, prop: -1 });
	const make = (placements: ReturnType<typeof at>[], more: Partial<InstanceSetOptions> = {}) =>
		new InstanceSet(scene, sources, placements, {
			name: 'Test',
			look: CITY_LOOK,
			parent: null,
			reach: () => 1e6,
			...more
		});
	return { scene, at, make };
};

describe('kit items cast by default (#1650)', () => {
	it('a set not shaded, of a kit with no cast reach of its own, still casts', () => {
		const { scene, at, make } = setup();
		const set = make([at(TOTE, 0), at(BEACON, 3)]);
		expect(rig.cast.map((m) => m.name).sort()).toEqual([
			`Test ${BEACON} shadow 0`,
			`Test ${TOTE} shadow 0`
		]);
		set.updateFixed(new Vector3(0, 0, 0));
		expect(auditShadows(scene)).toEqual([]);
		set.dispose();
	});

	it('the caster follows a replace: the beacon planted where the frame puts it', () => {
		const { at, make } = setup();
		const set = make([at(BEACON, 0)]);
		set.replace([]);
		set.updateFixed(new Vector3(0, 0, 0));
		const caster = rig.cast[0]!;
		expect(caster.thinInstanceCount).toBe(0);
		set.replace([at(BEACON, 30), at(BEACON, 40)]);
		set.updateFixed(new Vector3(0, 0, 0));
		expect(caster.thinInstanceCount).toBe(2);
		const first = Vector3.TransformCoordinates(
			Vector3.Zero(),
			Matrix.FromArray(caster.thinInstanceGetWorldMatrices()[0]!.asArray())
		);
		expect(first.x).toBeCloseTo(30);
		set.dispose();
	});

	it('a set that says why not casts nothing, and the audit takes its reason', () => {
		const { scene, at, make } = setup();
		const set = make([at(TOTE, 0)], { shadow: 'interior-only' });
		set.updateFixed(new Vector3(0, 0, 0));
		expect(rig.cast).toHaveLength(0);
		expect(auditShadows(scene)).toEqual([]);
		const view = scene.meshes.find((m) => m.name === `Test ${TOTE} 0`)!;
		expect(shadowOptOut(view)?.reason).toBe('interior-only');
		set.dispose();
	});

	it("a building's own pieces cast through its hull, with no stand-in", () => {
		const { scene, at, make } = setup();
		const set = make([at(TOTE, 0)], { shadow: 'hull' });
		set.updateFixed(new Vector3(0, 0, 0));
		expect(rig.cast).toHaveLength(0);
		expect(auditShadows(scene)).toEqual([]);
		set.dispose();
	});

	it('a phone: kits off its short list opt out for cost, the beacon still casts', () => {
		const { scene, at, make } = setup(true);
		const set = make([at(TOTE, 0), at(BEACON, 3)]);
		expect(rig.cast.map((m) => m.name)).toEqual([`Test ${BEACON} shadow 0`]);
		const tote = scene.meshes.find((m) => m.name === `Test ${TOTE} 0`)!;
		expect(shadowOptOut(tote)?.reason).toBe('perf');
		set.dispose();
	});

	it('uploads a caster only when its matrices change, so the rig keeps its maps (review of #1663)', () => {
		const { at, make } = setup();
		const set = make([at(BEACON, 0)]);
		const caster = rig.cast[0]!;
		const uploads = vi.spyOn(caster, 'thinInstanceBufferUpdated');
		const eye = new Vector3(0, 0, 0);
		set.updateFixed(eye);
		expect(uploads).toHaveBeenCalledTimes(1);
		// The same placement placed again each frame, as strikeView does: nothing to upload.
		set.replace([at(BEACON, 0)]);
		set.updateFixed(eye);
		set.updateFixed(eye);
		expect(uploads).toHaveBeenCalledTimes(1);
		// Moved: uploaded once more.
		set.replace([at(BEACON, 5)]);
		set.updateFixed(eye);
		expect(uploads).toHaveBeenCalledTimes(2);
		// One more instance with the first unchanged: uploaded.
		set.replace([at(BEACON, 5), at(BEACON, 9)]);
		set.updateFixed(eye);
		expect(uploads).toHaveBeenCalledTimes(3);
		set.dispose();
	});

	it("a posed caster (driveView's cars) uploads only when the poser moves it", () => {
		const { at, make } = setup();
		const set = make([at(TOTE, 0)]);
		const caster = rig.cast[0]!;
		const uploads = vi.spyOn(caster, 'thinInstanceBufferUpdated');
		let x = 12;
		set.setPoser((_p, out, i) => {
			Matrix.Translation(x, 0, -30).copyToArray(out, i * 16);
			return true;
		});
		const eye = new Vector3(0, 0, 0);
		set.updateFixed(eye);
		set.updateFixed(eye);
		expect(uploads).toHaveBeenCalledTimes(1);
		x = 13;
		set.updateFixed(eye);
		expect(uploads).toHaveBeenCalledTimes(2);
		const where = Vector3.TransformCoordinates(
			Vector3.Zero(),
			Matrix.FromArray(caster.thinInstanceGetWorldMatrices()[0]!.asArray())
		);
		expect(where.x).toBeCloseTo(13);
		set.dispose();
	});
});
