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
	// Shared edges, by welded point keys.
	const point = (i: number) =>
		`${Math.round(P[i * 3]! / WELD)},${Math.round(P[i * 3 + 1]! / WELD)},${Math.round(P[i * 3 + 2]! / WELD)}`;
	const keys: string[] = new Array<string>(I.length);
	for (let k = 0; k < I.length; k++) keys[k] = point(I[k]!);
	const edgeKey = (t: number, j: number) => {
		// The edge opposite corner j.
		const p = keys[t * 3 + ((j + 1) % 3)]!,
			q = keys[t * 3 + ((j + 2) % 3)]!;
		return p < q ? `${p}|${q}` : `${q}|${p}`;
	};
	const edges = new Map<string, number[]>();
	for (let t = 0; t < tris; t++)
		for (let j = 0; j < 3; j++) {
			const key = edgeKey(t, j);
			const list = edges.get(key);
			if (list) list.push(t);
			else edges.set(key, [t]);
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
			const others = edges.get(edgeKey(t, j))!;
			if (others.length !== 2) continue;
			const o = others[0] === t ? others[1]! : others[0]!;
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
