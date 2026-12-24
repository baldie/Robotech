/**
 * The craft's vertices as its merged copies read them (#2869): the camera
 * snapshot (craftSnapshot.ts), the shadow stand-in (lighting/standIn.ts) and
 * the city caster (city/craftCaster.ts) each start from the same parts, and the
 * first two are made again every time the craft leaves or returns to Fighter.
 * One copy a part, kept as long as its geometry, serves them all. Read only.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

const kept = new WeakMap<Geometry, Map<string, Float32Array>>();
const UNIT_NORMALS = 'unit normals';

function keep(mesh: Mesh, key: string, make: () => Float32Array): Float32Array {
	const geometry = mesh.geometry;
	if (!geometry) return make();
	let own = kept.get(geometry);
	if (!own) kept.set(geometry, (own = new Map()));
	let data = own.get(key);
	if (!data) own.set(key, (data = make()));
	return data;
}

/** The part's own values of `kind`, which it must have. */
export function ownVertices(mesh: Mesh, kind: string): Float32Array {
	return keep(mesh, kind, () => Float32Array.from(mesh.getVerticesData(kind)!));
}

/** Its normals at unit length; zeros for a part with none. */
export function unitNormals(mesh: Mesh): Float32Array {
	return keep(mesh, UNIT_NORMALS, () => {
		const raw = mesh.getVerticesData(VertexBuffer.NormalKind);
		const out = new Float32Array(mesh.getTotalVertices() * 3);
		if (!raw) return out;
		for (let o = 0; o < out.length; o += 3) {
			const x = raw[o]!,
				y = raw[o + 1]!,
				z = raw[o + 2]!;
			const l = Math.hypot(x, y, z);
			if (l > 0) {
				out[o] = x / l;
				out[o + 1] = y / l;
				out[o + 2] = z / l;
			}
		}
		return out;
	});
}

/**
 * The parts' indices end to end, each moved on by its part's offset. In 16 bits
 * where the vertices allow, as Babylon would choose from a plain array.
 */
export function joinIndices(
	parts: readonly { readonly mesh: Mesh; readonly offset: number }[],
	vertices: number
): Uint16Array | Uint32Array {
	const lists = parts.map((p) => p.mesh.getIndices()!);
	const length = lists.reduce((n, list) => n + list.length, 0);
	const out = vertices > 0xffff ? new Uint32Array(length) : new Uint16Array(length);
	let at = 0;
	lists.forEach((list, k) => {
		const { offset } = parts[k]!;
		for (let i = 0; i < list.length; i++) out[at++] = list[i]! + offset;
	});
	return out;
}
