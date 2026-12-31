// What the Cyclone casts (#2910). At 30,000 triangles it is most of what a
// desktop's cascade may spend on everything standing about and twice a phone's
// (worldCasters.ts), so in the cascades a coarse copy casts for it. Ridden, or
// with the pilot beside it, the machine itself casts, in the fine map a driven
// car has (casters.ts `CarCaster`, #2766).
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { shadowOnly } from '../casters';
import { castShadow } from '../shadowPolicy';

/** Corners nearer than this (m) become one: about a cascade's own texel at its finest, 7 cm, and a phone affords two of them. */
export const COARSE = 0.1;

/** The same shape in far fewer triangles: its corners drawn together on a grid, and what that flattens left out. */
export function coarse(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	cell = COARSE
): { positions: number[]; indices: number[] } {
	const cells = new Map<string, number>();
	const sums: [number, number, number, number][] = [];
	const at: number[] = [];
	for (let i = 0; i < positions.length; i += 3) {
		const p = [positions[i]!, positions[i + 1]!, positions[i + 2]!] as const;
		const key = p.map((v) => Math.round(v / cell)).join();
		let k = cells.get(key);
		if (k === undefined) {
			cells.set(key, (k = sums.length));
			sums.push([0, 0, 0, 0]);
		}
		const s = sums[k]!;
		for (const a of [0, 1, 2] as const) s[a] += p[a];
		s[3]++;
		at.push(k);
	}
	const seen = new Set<string>();
	const out: number[] = [];
	for (let t = 0; t < indices.length; t += 3) {
		const tri = [at[indices[t]!]!, at[indices[t + 1]!]!, at[indices[t + 2]!]!];
		if (new Set(tri).size < 3) continue;
		const key = [...tri].sort((a, b) => a - b).join();
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(...tri);
	}
	return { positions: sums.flatMap(([x, y, z, n]) => [x / n, y / n, z / n]), indices: out };
}

/** The coarse caster of what is drawn of `meshes` as they are posed now, hung on `root`, which stands at the origin. */
export function coarseCaster(
	scene: Scene,
	root: TransformNode,
	meshes: readonly AbstractMesh[]
): Mesh {
	const positions: number[] = [];
	const indices: number[] = [];
	const p = new Vector3();
	for (const mesh of meshes) {
		mesh.computeWorldMatrix(true);
		mesh.skeleton?.prepare(true);
		const posed = mesh.getPositionData(true) ?? [];
		const base = positions.length / 3;
		for (let i = 0; i < posed.length; i += 3) {
			Vector3.TransformCoordinatesFromFloatsToRef(
				posed[i]!,
				posed[i + 1]!,
				posed[i + 2]!,
				mesh.getWorldMatrix(),
				p
			);
			positions.push(p.x, p.y, p.z);
		}
		const { indexStart = 0, indexCount = 0 } = mesh.subMeshes?.[0] ?? {};
		for (const i of (mesh.getIndices() ?? []).slice(indexStart, indexStart + indexCount))
			indices.push(base + i);
	}
	const caster = new Mesh('Cyclone shadow', scene);
	const data = new VertexData();
	Object.assign(data, coarse(positions, indices));
	data.applyToMesh(caster);
	caster.isPickable = false;
	// No camera draws it: the rig's passes alone.
	caster.layerMask = 0x10000000;
	caster.parent = root;
	shadowOnly(scene).add(caster);
	castShadow(scene, [caster]);
	caster.onDisposeObservable.addOnce(() => shadowOnly(scene).delete(caster));
	return caster;
}
