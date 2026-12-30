// The solids tools/assets/salvage.ts builds its made parts from (#3444): boxes,
// open bays, cylinders and rocks. Apart from it so a test can hold their winding
// without David's packs: one wound inside out is culled in the game.

export type V3 = [number, number, number];
export interface Tri {
	p: [V3, V3, V3];
	mat: string;
	/** Display hex colour '#rrggbb'. */
	c: string;
}

export function mapVerts(tris: readonly Tri[], fn: (v: V3) => V3): Tri[] {
	return tris.map((t) => ({ ...t, p: [fn(t.p[0]), fn(t.p[1]), fn(t.p[2])] }));
}

export const shift = (tris: readonly Tri[], dx: number, dy: number, dz: number): Tri[] =>
	mapVerts(tris, ([x, y, z]) => [x + dx, y + dy, z + dz]);

export const rotX = (tris: readonly Tri[], a: number): Tri[] => {
	const c = Math.cos(a),
		s = Math.sin(a);
	return mapVerts(tris, ([x, y, z]) => [x, y * c - z * s, y * s + z * c]);
};

export const rotZ = (tris: readonly Tri[], a: number): Tri[] => {
	const c = Math.cos(a),
		s = Math.sin(a);
	return mapVerts(tris, ([x, y, z]) => [x * c - y * s, x * s + y * c, z]);
};

// ---- The solids. Every face winds counter-clockwise seen from outside (glTF's front). ----

export function quad(a: V3, b: V3, c: V3, d: V3, col: string, mat = 'P'): Tri[] {
	return [
		{ p: [a, b, c], mat, c: col },
		{ p: [a, c, d], mat, c: col }
	];
}

export function boxMesh(
	cx: number,
	cy: number,
	cz: number,
	w: number,
	h: number,
	d: number,
	col: string
): Tri[] {
	const [x0, x1] = [cx - w / 2, cx + w / 2];
	const [y0, y1] = [cy - h / 2, cy + h / 2];
	const [z0, z1] = [cz - d / 2, cz + d / 2];
	return [
		...quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col), // +z
		...quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col), // -z
		...quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col), // +x
		...quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col), // -x
		...quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col), // +y
		...quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col) // -y
	];
}

/** Open-front recessed dark cavity: back wall, top, bottom, left, right facing +z. */
export function cavityBox(
	cx: number,
	cy: number,
	cz: number,
	w: number,
	h: number,
	d: number,
	col: string,
	thick = 0.025
): Tri[] {
	return [
		...boxMesh(cx, cy, cz - d / 2 + thick / 2, w, h, thick, col), // back
		...boxMesh(cx, cy + h / 2 - thick / 2, cz, w, thick, d, col), // top
		...boxMesh(cx, cy - h / 2 + thick / 2, cz, w, thick, d, col), // bottom
		...boxMesh(cx - w / 2 + thick / 2, cy, cz, thick, h, d, col), // left
		...boxMesh(cx + w / 2 - thick / 2, cy, cz, thick, h, d, col) // right
	];
}

export function cylMesh(
	cx: number,
	cy: number,
	cz: number,
	r: number,
	long: number,
	col: string,
	axis: 'x' | 'y' | 'z' = 'y',
	segs = 8
): Tri[] {
	let tris: Tri[] = [];
	const y0 = -long / 2,
		y1 = long / 2;
	for (let i = 0; i < segs; i++) {
		const a0 = (i / segs) * Math.PI * 2;
		const a1 = ((i + 1) / segs) * Math.PI * 2;
		const [x0, z0] = [Math.cos(a0) * r, Math.sin(a0) * r];
		const [x1, z1] = [Math.cos(a1) * r, Math.sin(a1) * r];
		tris.push(
			{
				p: [
					[x0, y0, z0],
					[x1, y1, z1],
					[x1, y0, z1]
				],
				mat: 'P',
				c: col
			},
			{
				p: [
					[x0, y0, z0],
					[x0, y1, z0],
					[x1, y1, z1]
				],
				mat: 'P',
				c: col
			},
			{
				p: [
					[0, y1, 0],
					[x1, y1, z1],
					[x0, y1, z0]
				],
				mat: 'P',
				c: col
			},
			{
				p: [
					[0, y0, 0],
					[x0, y0, z0],
					[x1, y0, z1]
				],
				mat: 'P',
				c: col
			}
		);
	}
	if (axis === 'x') tris = rotZ(tris, -Math.PI / 2);
	else if (axis === 'z') tris = rotX(tris, Math.PI / 2);
	return shift(tris, cx, cy, cz);
}

/** Deterministic rock boulder centred at (cx, cy, cz). */
export function rockMesh(
	cx: number,
	cy: number,
	cz: number,
	rx: number,
	ry: number,
	rz: number,
	seed: number,
	col: string
): Tri[] {
	const pts: V3[] = [];
	const ring = (lat: number, count: number, offset: number) => {
		const y = Math.sin(lat);
		const rr = Math.cos(lat);
		for (let i = 0; i < count; i++) {
			const a = (i / count) * Math.PI * 2 + offset;
			const jitter = 0.78 + 0.38 * Math.abs(Math.sin(seed * 17.3 + i * 5.7 + lat * 11.1));
			pts.push([
				cx + Math.cos(a) * rr * rx * jitter,
				cy + y * ry * jitter,
				cz + Math.sin(a) * rr * rz * jitter
			]);
		}
	};
	pts.push([cx, cy + ry * 0.95, cz]); // 0: top
	ring(0.35, 6, seed * 0.4); // 1..6: upper ring
	ring(-0.45, 6, seed * 0.4 + 0.5); // 7..12: lower ring
	pts.push([cx, cy - ry * 0.7, cz]); // 13: bottom
	const tris: Tri[] = [];
	for (let i = 0; i < 6; i++) {
		const n = (i + 1) % 6;
		tris.push({ p: [pts[0]!, pts[1 + n]!, pts[1 + i]!], mat: 'P', c: col });
		tris.push({ p: [pts[1 + i]!, pts[1 + n]!, pts[7 + n]!], mat: 'P', c: col });
		tris.push({ p: [pts[1 + i]!, pts[7 + n]!, pts[7 + i]!], mat: 'P', c: col });
		tris.push({ p: [pts[13]!, pts[7 + i]!, pts[7 + n]!], mat: 'P', c: col });
	}
	return tris;
}
