// An InstanceSet's item is skipped by a camera none of its instances can reach (#4028),
// and never skipped while any corner of one is in view.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { Frustum } from '@babylonjs/core/Maths/math.frustum';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { seeded } from '../../core/breach/random';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef } from '../../core/city/kits';
import { InstanceSet, instanceMatrix, type KitItems } from './kitView';
import { CITY_LOOK } from './looks';

const item = 'rivercars/sedan' as ItemRef;
/** The box's half sizes and middle: long, and off its own origin, as a kit's items are. */
const HALF = [1, 2, 3] as const;
const MIDDLE = [4, 2, 0] as const;

function setup(placements: readonly Placement[]) {
	const scene = new Scene(new NullEngine());
	const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
	const box = CreateBox('source', { width: 2, height: 4, depth: 6 }, scene);
	box.bakeTransformIntoVertices(Matrix.Translation(...MIDDLE));
	const sources: KitItems = new Map([[item, { parts: [{ mesh: box, map }], triangles: 12 }]]);
	const parent = new Mesh('parent', scene);
	const set = new InstanceSet(scene, sources, placements, {
		name: 'Culled',
		look: CITY_LOOK,
		parent,
		shadow: 'hull',
		reach: () => 1e6
	});
	const camera = new FreeCamera('eye', new Vector3(0, 1.5, 0), scene);
	camera.minZ = 0.1;
	camera.maxZ = 500;
	const mesh = set.meshes()[0]!;
	const look = (x: number, y: number, z: number) => {
		camera.setTarget(camera.position.add(new Vector3(x, y, z)));
		const seen = camera.getViewMatrix(true).multiply(camera.getProjectionMatrix(true));
		parent.computeWorldMatrix(true);
		mesh.computeWorldMatrix(true);
		return { seen, drawn: mesh.isInFrustum(Frustum.GetPlanes(seen)) };
	};
	return { set, parent, mesh, look };
}

const at = (x: number, z: number, more: Partial<Placement> = {}): Placement =>
	({ item, x, y: 0, z, yaw: 0, scale: 1, prop: -1, ...more }) as Placement;

describe('an item out of every view is not drawn (#4028)', () => {
	it('draws it ahead, and skips it behind', () => {
		const { set, look } = setup([at(0, 40), at(3, 60)]);
		set.updateFixed(Vector3.Zero());
		expect(look(0, 0, 1).drawn).toBe(true);
		expect(look(0, 0, -1).drawn).toBe(false);
	});

	it('draws it while one instance of many is ahead', () => {
		const { set, look } = setup([at(0, -40), at(5, -60), at(0, 80)]);
		set.updateFixed(Vector3.Zero());
		expect(look(0, 0, 1).drawn).toBe(true);
	});

	it('follows what a poser moves, once uploaded', () => {
		const { set, look } = setup([at(0, 40)]);
		set.setPoser((_, out, i) => {
			instanceMatrix(out, i, 0, 0, -40, 0, 1);
			return true;
		});
		set.updateFixed(Vector3.Zero());
		expect(look(0, 0, 1).drawn).toBe(false);
		expect(look(0, 0, -1).drawn).toBe(true);
	});

	it('follows its parent, turned and moved', () => {
		const { set, parent, look } = setup([at(0, 40)]);
		set.updateFixed(Vector3.Zero());
		parent.rotation.y = Math.PI;
		expect(look(0, 0, 1).drawn).toBe(false);
		parent.rotation.y = 0;
		parent.position.z = -90;
		expect(look(0, 0, 1).drawn).toBe(false);
		expect(look(0, 0, -1).drawn).toBe(true);
	});

	it('follows a list swapped for a longer one', () => {
		const { set, look } = setup([at(0, -40)]);
		set.replace([at(0, -40), at(2, -50), at(4, -60), at(0, 40)]);
		set.updateFixed(Vector3.Zero());
		expect(look(0, 0, 1).drawn).toBe(true);
	});

	it('never skips one with a corner in view, however it is turned, stretched or tipped', () => {
		const rnd = seeded(4028);
		let shown = 0;
		let skipped = 0;
		for (let k = 0; k < 400; k++) {
			const p = at((rnd() - 0.5) * 80, (rnd() - 0.5) * 80, {
				yaw: rnd() * 7,
				scale: 0.5 + rnd() * 2,
				stretch: 0.5 + rnd() * 3,
				tall: 0.5 + rnd() * 3,
				tip: rnd() < 0.5 ? 0 : rnd() * 3
			});
			const { set, mesh, look } = setup([p]);
			set.updateFixed(Vector3.Zero());
			const { seen, drawn } = look(rnd() - 0.5, (rnd() - 0.5) * 0.4, rnd() - 0.5);
			const world = Matrix.FromArray(mesh.thinInstanceGetWorldMatrices()[0]!.m);
			let corner = false;
			for (let c = 0; c < 8; c++) {
				const v = new Vector3(
					MIDDLE[0] + (c & 1 ? HALF[0] : -HALF[0]),
					MIDDLE[1] + (c & 2 ? HALF[1] : -HALF[1]),
					MIDDLE[2] + (c & 4 ? HALF[2] : -HALF[2])
				);
				const w = Vector3.TransformCoordinates(v, world);
				corner ||= Frustum.IsPointInFrustum(w, Frustum.GetPlanes(seen));
			}
			if (corner) {
				shown++;
				expect(drawn, `${k}`).toBe(true);
			}
			if (!drawn) skipped++;
		}
		expect(shown).toBeGreaterThan(40);
		expect(skipped).toBeGreaterThan(100);
	});
});
