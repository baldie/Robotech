// Which of an InstanceSet's items any camera can see (#1454's budget): a thin-instanced
// mesh is one draw however many of its instances are behind the eye, and Babylon cannot
// tell, since the mesh's own bounds are one item's at the origin. So each item keeps a
// sphere round every instance it uploads, and is skipped by a camera none of them can reach.
import type { Matrix } from '@babylonjs/core/Maths/math';
import type { Plane } from '@babylonjs/core/Maths/math.plane';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

/** Metres added round every sphere: rounding, never a visible edge. */
const SLACK = 0.1;

/** The sphere round one item, in its own frame: every part of it. */
export interface ItemSphere {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly r: number;
}

/** The sphere round all of `meshes`' vertices; null if one of them has no bounds to read. */
export function sphereOf(meshes: readonly Mesh[]): ItemSphere | null {
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (const m of meshes) {
		const extend = m.geometry?.extend;
		if (!extend) return null;
		const a = extend.minimum.asArray();
		const b = extend.maximum.asArray();
		for (let k = 0; k < 3; k++) {
			lo[k] = Math.min(lo[k]!, a[k]!);
			hi[k] = Math.max(hi[k]!, b[k]!);
		}
	}
	const r = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2;
	if (!Number.isFinite(r)) return null;
	return { x: (lo[0]! + hi[0]!) / 2, y: (lo[1]! + hi[1]!) / 2, z: (lo[2]! + hi[2]!) / 2, r };
}

/** The longest of the three axes of the matrix at `o` in `m`: how much it grows a length at most. */
function growth(m: ArrayLike<number>, o: number): number {
	return Math.sqrt(
		Math.max(
			m[o]! ** 2 + m[o + 1]! ** 2 + m[o + 2]! ** 2,
			m[o + 4]! ** 2 + m[o + 5]! ** 2 + m[o + 6]! ** 2,
			m[o + 8]! ** 2 + m[o + 9]! ** 2 + m[o + 10]! ** 2
		)
	);
}

/** The first `count` instances of `matrices`, each as `sphere` where it stands: x, y, z, radius, in `out`. */
export function placeSpheres(
	sphere: ItemSphere,
	matrices: Float32Array,
	count: number,
	out: Float32Array
): void {
	const { x, y, z, r } = sphere;
	for (let i = 0; i < count; i++) {
		const o = i * 16;
		const at = i * 4;
		for (let k = 0; k < 3; k++)
			out[at + k] =
				x * matrices[o + k]! +
				y * matrices[o + 4 + k]! +
				z * matrices[o + 8 + k]! +
				matrices[o + 12 + k]!;
		out[at + 3] = r * growth(matrices, o) + SLACK;
	}
}

/** The planes in the frame `world` takes to the world, four numbers each: reused, one camera asks at a time. */
const local = new Float32Array(24);

/**
 * Whether any of the first `count` spheres reaches inside `planes`. The spheres are in
 * the frame of the set's parent; `world` takes them to the world. A sphere near a corner
 * may be counted in though it is out: never the other way round.
 */
export function anySeen(
	spheres: Float32Array,
	count: number,
	planes: readonly Plane[],
	world: Matrix
): boolean {
	const w = world.m;
	const grow = growth(w, 0);
	const n = Math.min(planes.length, 6);
	for (let k = 0; k < n; k++) {
		const { normal: a, d } = planes[k]!;
		for (let c = 0; c < 4; c++)
			local[k * 4 + c] =
				w[c * 4]! * a._x + w[c * 4 + 1]! * a._y + w[c * 4 + 2]! * a._z + (c === 3 ? d : 0);
	}
	next: for (let i = 0; i < count; i++) {
		const o = i * 4;
		const x = spheres[o]!;
		const y = spheres[o + 1]!;
		const z = spheres[o + 2]!;
		const r = -spheres[o + 3]! * grow;
		for (let k = 0; k < n; k++) {
			const p = k * 4;
			if (local[p]! * x + local[p + 1]! * y + local[p + 2]! * z + local[p + 3]! < r) continue next;
		}
		return true;
	}
	return false;
}
