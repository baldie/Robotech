// Ink for the city's prop kits (#318). The city's own geometry inks every face
// edge from the face's metres (geometry.ts); a downloaded model has no such
// faces, so this finds its creases instead: every triangle gets its own three
// corners and a barycentric coordinate, and an edge is inked where the model
// folds by more than `creaseDeg` or where it ends (an open edge). A flat face's
// triangulation is never inked. Engine-free: kitView.ts hands the arrays to
// Babylon, and the shader (propShader.ts) draws the line where a coordinate
// nears 0.
//
// The edge that must not be inked has its coordinate lifted by 1 at all three
// corners, so it never reaches 0 inside the triangle.

export interface InkInput {
	readonly positions: ArrayLike<number>;
	readonly indices: ArrayLike<number>;
	readonly uvs?: ArrayLike<number> | null;
	/** RGBA per vertex. */
	readonly colors?: ArrayLike<number> | null;
}

export interface InkGeometry {
	readonly positions: Float32Array;
	readonly normals: Float32Array;
	readonly uvs: Float32Array;
	readonly colors: Float32Array;
	/** vec3 per vertex: see the header. */
	readonly bary: Float32Array;
	readonly indices: Uint32Array;
}

/** Positions closer than this (metres) are one point, for finding shared edges. */
const WELD = 1e-4;

export function inkGeometry(input: InkInput, creaseDeg = 40): InkGeometry {
	const { positions: P, indices: I } = input;
	const tris = Math.floor(I.length / 3);
	const normals = new Float32Array(tris * 3);
	for (let t = 0; t < tris; t++) {
		const a = I[t * 3]! * 3,
			b = I[t * 3 + 1]! * 3,
			c = I[t * 3 + 2]! * 3;
		const ux = P[b]! - P[a]!,
			uy = P[b + 1]! - P[a + 1]!,
			uz = P[b + 2]! - P[a + 2]!;
		const vx = P[c]! - P[a]!,
			vy = P[c + 1]! - P[a + 1]!,
			vz = P[c + 2]! - P[a + 2]!;
		let nx = uy * vz - uz * vy,
			ny = uz * vx - ux * vz,
			nz = ux * vy - uy * vx;
		const len = Math.hypot(nx, ny, nz);
		if (len > 0) {
			nx /= len;
			ny /= len;
			nz /= len;
		} else {
			nx = 0;
			ny = 1;
			nz = 0;
		}
		normals[t * 3] = nx;
		normals[t * 3 + 1] = ny;
		normals[t * 3 + 2] = nz;
	}
	// Shared edges, by welded points: one id per point, found once per vertex,
	// and an edge keyed by its two ids as one number (#1919: string keys per
	// corner were most of a kit's bake, about a second of a city's load).
	const pointIds = new Map<string, number>();
	const vertexPoint = new Int32Array(Math.floor(P.length / 3)).fill(-1);
	const pointOf = (i: number) => {
		let id = vertexPoint[i]!;
		if (id >= 0) return id;
		const key = `${Math.round(P[i * 3]! / WELD)},${Math.round(P[i * 3 + 1]! / WELD)},${Math.round(P[i * 3 + 2]! / WELD)}`;
		id = pointIds.get(key) ?? pointIds.size;
		if (id === pointIds.size) pointIds.set(key, id);
		vertexPoint[i] = id;
		return id;
	};
	const corner = new Int32Array(I.length);
	for (let k = 0; k < I.length; k++) corner[k] = pointOf(I[k]!);
	const span = pointIds.size;
	// Each triangle's edge opposite corner j, as an index into the edge lists.
	const edgeOf = new Int32Array(tris * 3);
	const edgeIds = new Map<number, number>();
	const count: number[] = [];
	const first: number[] = [];
	const second: number[] = [];
	for (let t = 0; t < tris; t++)
		for (let j = 0; j < 3; j++) {
			const p = corner[t * 3 + ((j + 1) % 3)]!,
				q = corner[t * 3 + ((j + 2) % 3)]!;
			const key = p < q ? p * span + q : q * span + p;
			let e = edgeIds.get(key);
			if (e === undefined) {
				e = count.length;
				edgeIds.set(key, e);
				count.push(0);
				first.push(t);
				second.push(-1);
			}
			if (count[e] === 1) second[e] = t;
			count[e]!++;
			edgeOf[t * 3 + j] = e;
		}
	const cosCrease = Math.cos((creaseDeg * Math.PI) / 180);

	const n = tris * 3;
	const out = {
		positions: new Float32Array(n * 3),
		normals: new Float32Array(n * 3),
		uvs: new Float32Array(n * 2),
		colors: new Float32Array(n * 4),
		bary: new Float32Array(n * 3),
		indices: new Uint32Array(n)
	};
	const { uvs, colors } = input;
	for (let t = 0; t < tris; t++) {
		const lift = [0, 0, 0];
		for (let j = 0; j < 3; j++) {
			const e = edgeOf[t * 3 + j]!;
			if (count[e] !== 2) continue;
			const o = first[e] === t ? second[e]! : first[e]!;
			const dot =
				normals[t * 3]! * normals[o * 3]! +
				normals[t * 3 + 1]! * normals[o * 3 + 1]! +
				normals[t * 3 + 2]! * normals[o * 3 + 2]!;
			if (dot >= cosCrease) lift[j] = 1;
		}
		for (let v = 0; v < 3; v++) {
			const src = I[t * 3 + v]!;
			const dst = t * 3 + v;
			out.indices[dst] = dst;
			for (let k = 0; k < 3; k++) {
				out.positions[dst * 3 + k] = P[src * 3 + k]!;
				out.normals[dst * 3 + k] = normals[t * 3 + k]!;
				out.bary[dst * 3 + k] = (k === v ? 1 : 0) + lift[k]!;
			}
			out.uvs[dst * 2] = uvs ? uvs[src * 2]! : 0;
			out.uvs[dst * 2 + 1] = uvs ? uvs[src * 2 + 1]! : 0;
			for (let k = 0; k < 4; k++) out.colors[dst * 4 + k] = colors ? colors[src * 4 + k]! : 1;
		}
	}
	return out;
}
