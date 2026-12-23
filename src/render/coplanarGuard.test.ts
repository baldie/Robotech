import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Scene } from '@babylonjs/core/scene';
import { wallBreach } from '../core/arrival/wall';
import { doorPlate, doorShift } from '../core/breach/doors';
import { CITY, cityLayout } from '../core/city/layout';
import { pickHole } from '../core/waves/raid';
import { coloured, raidHole, wallDoors } from './arrival/index';
import { spaceDiorama } from './arrival/space';
import { doorway, wallGeometry } from './arrival/wall';
import { coplanar, type OverlayKind } from './coplanar';
import { GUARD_EPSILON, meshFaces, unorderedCoplanar, type GuardFace } from './coplanarGuard';

let scene: Scene;
beforeEach(() => {
	scene = new Scene(new NullEngine());
});
afterEach(() => scene.dispose());

const faces = () =>
	scene.meshes.filter((m): m is Mesh => m instanceof Mesh && m.isEnabled()).flatMap(meshFaces);

/** A square in the plane z = `z`, facing -z, `half` metres across, under its own material. */
function square(name: string, z: number, half: number, kind?: OverlayKind): Mesh {
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = [-half, -half, z, -half, half, z, half, half, z, half, -half, z];
	data.indices = [0, 1, 2, 0, 2, 3];
	data.applyToMesh(mesh);
	const material = new StandardMaterial(name, scene);
	if (kind) coplanar(material, kind);
	mesh.material = material;
	return mesh;
}

describe('the coplanar guard (#1028)', () => {
	it('catches a quad laid a centimetre off a wall without registering', () => {
		square('wall', 0, 10);
		square('poster', -0.01, 2);
		expect(unorderedCoplanar(faces())).toEqual([
			{ front: 'poster', back: 'wall', gap: expect.closeTo(0.01, 6) }
		]);
	});

	it('lets it be once the poster registers, and catches it again lying on a kind as high as itself', () => {
		square('wall', 0, 10);
		square('poster', -0.01, 2, 'sign');
		expect(unorderedCoplanar(faces())).toEqual([]);
		square('scorch', -0.02, 1, 'lanePaint');
		expect(unorderedCoplanar(faces()).map((f) => [f.front, f.back].sort())).toEqual([
			['poster', 'scorch']
		]);
	});

	it('leaves alone faces past epsilon, faces that only share an edge, and faces back to back', () => {
		square('wall', 0, 10);
		square('far', -GUARD_EPSILON - 0.01, 2);
		const next = square('next door', 0, 5);
		next.position.x = 15;
		const back = square('back', -0.01, 2);
		back.rotation.y = Math.PI;
		expect(unorderedCoplanar(faces())).toEqual([]);
	});

	it('never orders two faces of one material, however it is registered', () => {
		const solid: GuardFace[] = [
			{ mesh: 'a', layer: 3, group: 'm', a: [0, 0, 0], b: [0, 1, 0], c: [1, 0, 0] },
			{ mesh: 'a', layer: 3, group: 'm', a: [0, 0, -0.01], b: [0, 1, -0.01], c: [1, 0, -0.01] }
		];
		expect(unorderedCoplanar(solid)).toHaveLength(1);
	});
});

describe('the doors and holes in the hold’s walls, under the guard (#1028)', () => {
	const breach = wallBreach(cityLayout(7));

	it.each([0, 0.5, 1])(
		'the end wall’s breach: wound, space, leaves and hazard edges, %s open',
		(open) => {
			coloured(
				scene,
				'Wall breach',
				wallGeometry(breach, { open: doorway(breach) }),
				'breachWound'
			);
			spaceDiorama(scene, 'Wall door space', breach, true);
			const doors = wallDoors(scene, breach);
			doors.show(true);
			doors.step(open > 0.75, 0, true);
			if (open > 0 && open < 1) {
				doors.step(true, 1, false);
				// Most of the way: step until about half open.
				for (let i = 0; i < 2000; i++) if (doors.step(true, 1, false) >= open) break;
			}
			const all = faces();
			expect(all.some((f) => /^Wall door (leaves|edges)$/.test(f.mesh))).toBe(open < 1);
			expect(unorderedCoplanar(all)).toEqual([]);
		}
	);

	it.each([1, 5, 9])(
		'a raid’s hole (seed %s): wound, space and its shutter, half and fully down',
		(seed) => {
			const hole = raidHole(scene, pickHole(CITY, breach, [], seed, 1), 0);
			for (let i = 0; i < 2000 && faces().every((f) => !f.mesh.startsWith('Raid shutter')); i++)
				hole.step(false, 1);
			expect(unorderedCoplanar(faces())).toEqual([]);
			for (let i = 0; i < 5000; i++) hole.step(false, 1);
			expect(unorderedCoplanar(faces())).toEqual([]);
		}
	);

	it.each([1, 0.5, 0.1])('the hull breach’s two door plates, %s shut', (closed) => {
		const outline = [
			{ u: -60, v: -40 },
			{ u: 55, v: -35 },
			{ u: 50, v: 45 },
			{ u: -58, v: 38 }
		];
		const plates = ([-1, 1] as const).flatMap((side) => {
			const plate = doorPlate(outline, side);
			const shift = doorShift(closed, side, outline);
			const at = (i: number) =>
				[
					plate.positions[3 * i]! + shift,
					plate.positions[3 * i + 1]!,
					plate.positions[3 * i + 2]!
				] as const;
			const out: GuardFace[] = [];
			for (let t = 0; t < plate.indices.length; t += 3)
				out.push({
					mesh: `Breach door ${side}`,
					layer: 0,
					// One material for both, as render/breach draws them.
					group: 'Breach doors',
					a: at(plate.indices[t]!),
					b: at(plate.indices[t + 1]!),
					c: at(plate.indices[t + 2]!)
				});
			return out;
		});
		expect(unorderedCoplanar(plates)).toEqual([]);
	});
});
