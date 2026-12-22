// Every car casts a shadow (#1334): parked, driven and wrecked, on the same
// path as the street's other props (#334). The street's props and the driven
// cars are both shaded InstanceSets (render/city/props.ts, driveView.ts): this
// holds that a car item in one registers its own caster meshes with the city's
// shadow rig, and that the caster follows the car where the poser puts it.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { castReachOf } from '../../core/city/budget';
import { CAR_KITS, RIVER_CARS, type ItemRef } from '../../core/city/kits';
import { instanceMatrix, InstanceSet, type KitItems } from './kitView';
import { CITY_LOOK } from './looks';

const rig = vi.hoisted(() => ({
	lowPower: false,
	cast: [] as Mesh[]
}));

vi.mock('./shadowRig', () => ({
	rigOf: () => ({
		mode: 'full',
		castReach: (kit: string) => castReachOf(kit, rig.lowPower),
		cast: (meshes: readonly Mesh[]) => rig.cast.push(...meshes),
		receive: () => {}
	})
}));

const setup = (lowPower: boolean) => {
	rig.lowPower = lowPower;
	rig.cast.length = 0;
	const scene = new Scene(new NullEngine());
	const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
	const items = [...new Set(Object.values(RIVER_CARS).flat())] as ItemRef[];
	const sources: KitItems = new Map(
		items.map((item) => {
			const box = CreateBox(item, { size: 1 }, scene);
			box.setEnabled(false);
			return [item, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }];
		})
	);
	const placements = items.map((item, i) => ({
		item,
		x: i * 6,
		y: 0,
		z: 4,
		yaw: 0,
		scale: 1,
		prop: -1
	}));
	return { scene, sources, placements, items };
};

describe('every car casts a shadow (#1334)', () => {
	it('on both tiers: the car kits are casting kits', () => {
		for (const kit of CAR_KITS)
			for (const lowPower of [false, true]) expect(castReachOf(kit, lowPower)).toBeGreaterThan(0);
	});

	for (const lowPower of [false, true])
		it(`registers each car's caster with the shadow rig, and draws it near the eye (${lowPower ? 'low power' : 'desktop'})`, () => {
			const { scene, sources, placements, items } = setup(lowPower);
			const set = new InstanceSet(scene, sources, placements, {
				name: 'Street',
				look: CITY_LOOK,
				parent: null,
				shaded: true,
				reach: () => 1e6
			});
			// A caster for every kind of car, apart from the meshes the cameras draw.
			for (const item of items)
				expect(rig.cast.some((m) => m.name === `Street ${item} shadow 0`)).toBe(true);
			set.updateFixed(new Vector3(0, 0, 0));
			for (const m of rig.cast) {
				expect(m.isEnabled()).toBe(true);
				expect(m.thinInstanceCount).toBe(1);
			}
			// Far past the cast reach: none drawn into the map.
			set.updateFixed(new Vector3(5000, 0, 0));
			for (const m of rig.cast) expect(m.thinInstanceCount).toBe(0);
			set.dispose();
		});

	it('the driven car: its caster stands where the poser puts it', () => {
		const { scene, sources, placements } = setup(false);
		const van = placements.find((p) => p.item === 'rivercars/van')!;
		const set = new InstanceSet(scene, sources, [van], {
			name: 'Driven cars',
			look: CITY_LOOK,
			parent: null,
			shaded: true,
			reach: () => 1e6,
			ownGeometry: true
		});
		set.setPoser((p, out, i) => {
			instanceMatrix(out, i, 12, 0, -30, Math.PI / 2, p.scale);
			return true;
		});
		set.updateFixed(new Vector3(0, 0, 0));
		expect(rig.cast).toHaveLength(1);
		const caster = rig.cast[0]!;
		expect(caster.thinInstanceCount).toBe(1);
		const at = Vector3.TransformCoordinates(
			Vector3.Zero(),
			Matrix.FromArray(caster.thinInstanceGetWorldMatrices()[0]!.asArray())
		);
		expect(at.x).toBeCloseTo(12);
		expect(at.z).toBeCloseTo(-30);
		set.dispose();
	});
});
