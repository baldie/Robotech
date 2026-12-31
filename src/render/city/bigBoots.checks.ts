// What the tests of the big boots (#4277) measure them by: the three models as the game loads
// them, whether anything of the bike is inside a boot, and how far a boot is over the road.
import { readFileSync } from 'node:fs';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { loadInBabylon } from '../../../tools/assets/babylon';
import type { Side } from './bigBoots';
import { createCycloneModel, CYCLONE_URLS, loadCyclone } from './cycloneModel';
import { createCycloneSwapModel } from './cycloneSwapModel';
import { boneOf } from './footBoots';
import { loadRand, RAND_URL } from './randModel';

export const fileOf = (url: string) =>
	`data:;base64,${readFileSync(`public${url}`).toString('base64')}`;

export async function booted(scene: Scene, bigBoots = true) {
	await loadInBabylon(`public${CYCLONE_URLS.rider}`);
	const files = await loadCyclone(scene, {
		cyclone: fileOf(CYCLONE_URLS.cyclone),
		rider: fileOf(CYCLONE_URLS.rider)
	});
	const bare = createCycloneModel(scene, files);
	const armour = await loadRand(scene, fileOf(RAND_URL));
	const model = createCycloneSwapModel(scene, bare, armour, true, bigBoots);
	const shell = model.meshes.find((m) => m.name.endsWith('shell'))!;
	return { bare, model, shell };
}

/** How a joint of a mesh's has turned what is on it from where the file has it. */
export function moved(mesh: AbstractMesh, joint: string): Matrix {
	const bone = mesh.skeleton!.bones.find((b) => (b.getTransformNode()?.name ?? b.name) === joint)!;
	const node = bone.getTransformNode()!;
	const chain = [node];
	for (let n = node.parent as typeof node | null; n; n = n.parent as typeof node | null)
		chain.unshift(n);
	for (const n of chain) n.computeWorldMatrix(true);
	return bone.getAbsoluteInverseBindMatrix().multiply(node.getWorldMatrix());
}

/** Points all over the faces of `mesh` that `is` says, no further apart than `step` (m), in the world as it is posed. */
export function surface(
	mesh: AbstractMesh,
	is: (joint: string) => boolean,
	step = 0.02
): Vector3[] {
	const names: string[] = [];
	for (const b of mesh.skeleton!.bones) names[b.getIndex()] = b.getTransformNode()?.name ?? b.name;
	const by = mesh.getVerticesData('matricesIndices')!;
	const at = mesh.getVerticesData('position')!;
	const index = mesh.getIndices()!;
	const turns = new Map<number, Matrix>();
	const out: Vector3[] = [];
	const corner = (v: number) => {
		const bone = by[v * 4]!;
		if (!turns.has(bone)) turns.set(bone, moved(mesh, names[bone]!));
		return Vector3.TransformCoordinates(Vector3.FromArray(at, v * 3), turns.get(bone)!);
	};
	for (let i = 0; i < index.length; i += 3) {
		if (!is(names[by[index[i]! * 4]!]!)) continue;
		const [a, b, c] = [0, 1, 2].map((k) => corner(index[i + k]!)) as [Vector3, Vector3, Vector3];
		const [ab, ac] = [b.subtract(a), c.subtract(a)];
		const n = Math.max(1, Math.ceil(Math.max(ab.length(), ac.length()) / step));
		for (let u = 0; u <= n; u++)
			for (let v = 0; u + v <= n; v++) out.push(a.add(ab.scale(u / n)).add(ac.scale(v / n)));
	}
	return out;
}

const CELL = 0.02;
const cellOf = (x: number, z: number) => x * 4096 + z;
/** Whether a point of the armour's file is inside a boot of its, which is closed all round. */
export function insideBoot(shell: AbstractMesh, side: Side): (p: Vector3) => boolean {
	const at = shell.getVerticesData('position')!;
	const by = shell.getVerticesData('matricesIndices')!;
	const index = shell.getIndices()!;
	const bone = boneOf(shell, `foot_${side}`);
	const cells = new Map<number, number[][]>();
	for (let i = 0; i < index.length; i += 3) {
		const v = [0, 1, 2].map((k) => index[i + k]!);
		if (by[v[0]! * 4] !== bone) continue;
		const t = v.flatMap((c) => [at[c * 3]!, at[c * 3 + 1]!, at[c * 3 + 2]!]);
		const of = (k: number) => [t[k]!, t[k + 3]!, t[k + 6]!];
		const from = (k: number) => Math.floor(Math.min(...of(k)) / CELL);
		const to = (k: number) => Math.floor(Math.max(...of(k)) / CELL);
		for (let x = from(0); x <= to(0); x++)
			for (let z = from(2); z <= to(2); z++) {
				const key = cellOf(x, z);
				if (!cells.has(key)) cells.set(key, []);
				cells.get(key)!.push(t);
			}
	}
	return (p) => {
		let over = 0;
		for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of (cells.get(
			cellOf(Math.floor(p.x / CELL), Math.floor(p.z / CELL))
		) ?? []) as [number, number, number, number, number, number, number, number, number][]) {
			const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
			if (Math.abs(d) < 1e-14) continue;
			const u = ((p.x - ax) * (cz - az) - (cx - ax) * (p.z - az)) / d;
			const v = ((bx - ax) * (p.z - az) - (p.x - ax) * (bz - az)) / d;
			if (u < 0 || v < 0 || u + v > 1) continue;
			if (ay + u * (by - ay) + v * (cy - ay) > p.y) over++;
		}
		return over % 2 === 1;
	};
}

/** Which of `points` (in the world) are inside a boot as it is now. */
export function within(
	shell: AbstractMesh,
	side: Side,
	inside: (p: Vector3) => boolean,
	points: readonly Vector3[]
): Vector3[] {
	const back = moved(shell, `foot_${side}`).invert();
	return points.filter((p) => inside(Vector3.TransformCoordinates(p, back)));
}

/** Every corner of a boot in the world. */
export function cornersOf(shell: AbstractMesh, side: Side): Vector3[] {
	const at = shell.getVerticesData('position')!;
	const by = shell.getVerticesData('matricesIndices')!;
	const bone = boneOf(shell, `foot_${side}`);
	const to = moved(shell, `foot_${side}`);
	const out: Vector3[] = [];
	for (let v = 0; v < at.length / 3; v++)
		if (by[v * 4] === bone)
			out.push(Vector3.TransformCoordinates(Vector3.FromArray(at, v * 3), to));
	return out;
}

/** Where a joint is in the world, and the turn it has. */
export function jointOf(mesh: AbstractMesh, name: string) {
	const m = moved(mesh, name);
	const node = mesh.skeleton!.bones.map((b) => b.getTransformNode()!).find((n) => n.name === name)!;
	const [size, turn, at] = [new Vector3(), new Quaternion(), new Vector3()];
	m.decompose(size, turn, at);
	return { at: node.absolutePosition.clone(), turn, size };
}
