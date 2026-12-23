// A placement the poser moves is in reach by where it is drawn, not where it
// was placed (#1854): the driven car kept its shadow only while its parking
// spot was within the kit's cast reach of the eye.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import type { ItemRef } from '../../core/city/kits';
import { InstanceSet, instanceMatrix, type KitItems } from './kitView';
import { CITY_LOOK } from './looks';

const cast: Mesh[] = [];
vi.mock('./shadowRig', () => ({
	rigOf: () => ({
		mode: 'full',
		castReach: () => 60,
		cast: (meshes: readonly Mesh[]) => cast.push(...meshes)
	})
}));

describe('a moved placement is in reach where it stands (#1854)', () => {
	const setup = (reach: number) => {
		cast.length = 0;
		const scene = new Scene(new NullEngine());
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const box = CreateBox('source', { size: 1 }, scene);
		box.setEnabled(false);
		const item = 'rivercars/sedan' as ItemRef;
		const sources: KitItems = new Map([
			[item, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }]
		]);
		const parked = { item, x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 };
		const set = new InstanceSet(scene, sources, [parked], {
			name: 'Driven cars',
			look: CITY_LOOK,
			parent: null,
			reach: () => reach
		});
		// Driven 500 m down the road from where it was parked.
		const at = { x: 500, z: 0 };
		set.setPoser((p, out, i) => {
			instanceMatrix(out, i, at.x, 0, at.z, 0, p.scale);
			return true;
		});
		const view = set.meshes()[0]!;
		return { set, at, view, caster: () => cast[0]! };
	};

	it('casts its shadow beside the eye, far from where it was parked', () => {
		const { set, caster } = setup(1e6);
		set.updateFixed(new Vector3(500, 2, 4));
		expect(caster().thinInstanceCount).toBe(1);
		expect(caster().isEnabled()).toBe(true);
	});

	it('casts none at its parking spot once it has been driven away', () => {
		const { set, caster } = setup(1e6);
		set.updateFixed(new Vector3(0, 2, 4));
		expect(caster().thinInstanceCount).toBe(0);
	});

	it('is drawn by where it stands too, within a reach smaller than the drive', () => {
		const { set, view } = setup(100);
		set.updateFixed(new Vector3(500, 2, 4));
		expect(view.thinInstanceCount).toBe(1);
		set.updateFixed(new Vector3(0, 2, 4));
		expect(view.thinInstanceCount).toBe(0);
	});

	it('draws only what is in reach and not hidden, each with its own matrix, and never asks the hider about the rest', () => {
		const scene = new Scene(new NullEngine());
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const box = CreateBox('source', { size: 1 }, scene);
		const item = 'rivercars/sedan' as ItemRef;
		const at = (x: number) => ({ item, x, y: 1, z: 2, yaw: x / 7, scale: 1.5, prop: -1 });
		// Near, far, near but hidden, moved in from far, near, far.
		const [a, far, hidden, moved, b, last] = [5, 900, 10, 800, 20, 700].map(at);
		cast.length = 0;
		const set = new InstanceSet(
			scene,
			new Map([[item, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }]]),
			[a!, far!, hidden!, moved!, b!, last!],
			{ name: 'Mixed', look: CITY_LOOK, parent: null, reach: () => 50 }
		);
		set.setPoser((p, out, i) => {
			if (p !== moved) return false;
			instanceMatrix(out, i, 15, 1, 2, 0.3, 1.5);
			return true;
		});
		const asked = new Set<unknown>();
		set.setHider((p) => {
			asked.add(p);
			return p === hidden;
		});
		set.updateFixed(new Vector3(0, 0, 0));
		const want = new Float32Array(3 * 16);
		instanceMatrix(want, 0, 5, 1, 2, 5 / 7, 1.5);
		instanceMatrix(want, 1, 15, 1, 2, 0.3, 1.5);
		instanceMatrix(want, 2, 20, 1, 2, 20 / 7, 1.5);
		for (const mesh of [set.meshes()[0]!, cast[0]!]) {
			expect(mesh.thinInstanceCount).toBe(3);
			const drawn = mesh.thinInstanceGetWorldMatrices().flatMap((m) => [...m.asArray()]);
			expect(drawn).toEqual([...want]);
		}
		expect([...asked]).toEqual([a, hidden, moved, b]);
	});
});
