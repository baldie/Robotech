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
});
