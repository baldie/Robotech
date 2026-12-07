// The flagship's geometry (#155): the lofted hull plus the parts that sit on
// it, merged into one primitive per level of detail so each ship is one draw.
import {
	BOW_X,
	GROOVE_AT,
	HULL_LENGTH,
	HULL_X0,
	LENGTH,
	STERN_X,
	grooveDepth,
	hullPoint,
	loftNormal,
	section,
	type Vec3
} from './hull';
import { rng } from './noise';

export class MeshData {
	readonly positions: number[] = [];
	readonly normals: number[] = [];
	readonly uvs: number[] = [];
	readonly indices: number[] = [];

	vertex(p: Vec3, n: Vec3, uv: [number, number]): number {
		this.positions.push(...p);
		this.normals.push(...n);
		this.uvs.push(...uv);
		return this.positions.length / 3 - 1;
	}

	tri(a: number, b: number, c: number): void {
		this.indices.push(a, b, c);
	}

	get triangles(): number {
		return this.indices.length / 3;
	}
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The atlas, along u: the jaws' strip, then the hull body bow to stern, then
 * the engine bells' strip. Round v, every strip is the section from starboard
 * over the top (hull.ts theta / 2pi).
 */
export const JAW_U = 0.16;
export const ENGINE_U = 0.955;
/** How far back from the bow tip the jaws' strip reaches. */
export const JAW_LENGTH = 900;
/** u of a point on the hull body, or on anything that sits on it. */
export const hullU = (x: number) =>
	JAW_U + Math.min(Math.max((x - HULL_X0) / HULL_LENGTH, 0), 1) * (ENGINE_U - JAW_U);
/** u of a point on a jaw: the upper jaw has the first half of the strip, the lower the second. */
export const jawU = (x: number, sign: 1 | -1) =>
	(Math.min(Math.max((x - BOW_X) / JAW_LENGTH, 0), 1) * 0.98 + (sign > 0 ? 0 : 1)) * (JAW_U / 2);

/**
 * Cylindrical projection about the hull's centre line: what every part but the
 * engines maps through, so pods, keel and spine pick up the hull's paint and
 * lights where they sit. `near` unwraps v next to a reference so a part that
 * straddles the seam never smears the whole atlas across one triangle.
 */
export function hullUv(p: Vec3, near?: number): [number, number] {
	const t = Math.min(Math.max((p[0] - HULL_X0) / HULL_LENGTH, 0), 1);
	const y = p[1] - section(t).y;
	let v = Math.atan2(y, p[2]) / (2 * Math.PI);
	if (v < 0) v += 1;
	if (near !== undefined) v += Math.round(near - v);
	return [hullU(p[0]), v];
}

/**
 * A lofted surface over t (0..1, along) and theta (0..2pi, around), with a
 * duplicated seam column so the texture wraps cleanly.
 */
function loft(
	mesh: MeshData,
	f: (t: number, theta: number) => Vec3,
	ts: number[],
	around: number,
	uv: (t: number, theta: number, p: Vec3) => [number, number]
): void {
	const base = mesh.positions.length / 3;
	for (const t of ts) {
		for (let j = 0; j <= around; j++) {
			const theta = (j / around) * 2 * Math.PI;
			const p = f(t, theta);
			mesh.vertex(p, loftNormal(f, t, theta), uv(t, theta, p));
		}
	}
	const row = around + 1;
	for (let i = 0; i + 1 < ts.length; i++) {
		for (let j = 0; j < around; j++) {
			const a = base + i * row + j,
				b = base + (i + 1) * row + j,
				c = b + 1,
				d = a + 1;
			mesh.tri(a, b, c);
			mesh.tri(a, c, d);
		}
	}
}

/** Stations along the hull: dense over the bow cap, even behind it. */
function hullStations(along: number): number[] {
	const capRows = Math.max(4, Math.round(along * 0.12));
	const ts: number[] = [];
	for (let i = 0; i < capRows; i++) ts.push(0.1 * (i / capRows) ** 1.35);
	const rest = along - capRows;
	for (let i = 0; i <= rest; i++) ts.push(0.1 + 0.9 * (i / rest));
	return ts;
}

function addHull(mesh: MeshData, along: number, around: number): void {
	loft(
		mesh,
		(t, th) => hullPoint(t, th),
		hullStations(along),
		around,
		(t, th) => [hullU(HULL_X0 + t * HULL_LENGTH), th / (2 * Math.PI)]
	);
	// The stern face, a fan behind the engines.
	const ring: number[] = [];
	const centreP: Vec3 = [STERN_X - 6, section(1).y, 0];
	const centre = mesh.vertex(centreP, [1, 0, 0], [ENGINE_U + 0.01, 0.2]);
	for (let j = 0; j <= around; j++) {
		const th = (j / around) * 2 * Math.PI;
		ring.push(
			mesh.vertex(hullPoint(1, th), [1, 0, 0], [ENGINE_U + 0.01, 0.1 + 0.2 * (j / around)])
		);
	}
	for (let j = 0; j < around; j++) mesh.tri(centre, ring[j + 1]!, ring[j]!);
}

/** A slender lofted body along the hull between t0 and t1, its ends rounded off. */
function addRunner(
	mesh: MeshData,
	t0: number,
	t1: number,
	along: number,
	around: number,
	shape: (t: number) => { y: number; w: number; h: number; z?: number },
	n = 2.4
): void {
	const f = (k: number, th: number): Vec3 => {
		const t = t0 + (t1 - t0) * k;
		const end = Math.pow(Math.max(0, 1 - Math.abs(2 * k - 1) ** 6), 0.5);
		const s = shape(t);
		const c = Math.cos(th),
			sn = Math.sin(th);
		const z = s.w * end * Math.sign(c) * Math.abs(c) ** (2 / n);
		const y = s.h * end * Math.sign(sn) * Math.abs(sn) ** (2 / n);
		return [HULL_X0 + t * HULL_LENGTH, s.y + y, (s.z ?? 0) + z];
	};
	const ts = Array.from({ length: along + 1 }, (_, i) => i / along);
	let ref: number | undefined;
	loft(mesh, f, ts, around, (_t, _th, p) => {
		const uv = hullUv(p, ref);
		ref ??= uv[1];
		return uv;
	});
}

/** A closed prism or box made of flat faces, for turrets, barrels and fins. */
function addSlab(mesh: MeshData, bottom: Vec3[], top: Vec3[], near?: number): void {
	const centre = mul(
		[...bottom, ...top].reduce((a, b) => add(a, b), [0, 0, 0] as Vec3),
		1 / (bottom.length + top.length)
	);
	const ref = near ?? hullUv(centre)[1];
	const face = (pts: Vec3[]) => {
		let n = norm(cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!)));
		// Wind every face outward from the slab's centre.
		const mid = mul(
			pts.reduce((a, b) => add(a, b), [0, 0, 0] as Vec3),
			1 / pts.length
		);
		if (dot(n, sub(mid, centre)) < 0) {
			pts = [...pts].reverse();
			n = mul(n, -1);
		}
		const ids = pts.map((p) => mesh.vertex(p, n, hullUv(p, ref)));
		for (let i = 1; i + 1 < ids.length; i++) mesh.tri(ids[0]!, ids[i]!, ids[i + 1]!);
	};
	const m = bottom.length;
	face(bottom);
	face(top);
	for (let i = 0; i < m; i++) {
		const j = (i + 1) % m;
		face([bottom[i]!, bottom[j]!, top[j]!, top[i]!]);
	}
}

/** A frame on the hull at (t, theta): the point, its normal, and a tangent toward the bow. */
function frameAt(t: number, theta: number): { p: Vec3; n: Vec3; fwd: Vec3; side: Vec3 } {
	const f = (a: number, b: number) => hullPoint(a, b);
	const p = f(t, theta);
	const n = loftNormal(f, t, theta);
	let fwd = norm(sub(f(t - 0.002, theta), f(t + 0.002, theta)));
	const side = norm(cross(n, fwd));
	fwd = norm(cross(side, n));
	return { p, n, fwd, side };
}

/** A turret: a hexagonal mount and one or two barrels aimed at the bow. */
function addTurret(mesh: MeshData, t: number, theta: number, size: number, twin: boolean): void {
	const { p, n, fwd, side } = frameAt(t, theta);
	const ring = (r: number, h: number): Vec3[] =>
		Array.from({ length: 6 }, (_, k) => {
			const a = (k / 6) * 2 * Math.PI;
			return add(add(p, mul(n, h)), add(mul(fwd, Math.cos(a) * r), mul(side, Math.sin(a) * r)));
		});
	addSlab(mesh, ring(size, -size * 0.6), ring(size * 0.8, size * 0.75));
	const barrels = twin ? [-0.35, 0.35] : [0];
	for (const o of barrels) {
		const root = add(add(p, mul(n, size * 0.45)), mul(side, o * size));
		const half = size * 0.13;
		const len = size * 3.2;
		const quad = (at: Vec3): Vec3[] => [
			add(at, add(mul(side, -half), mul(n, -half))),
			add(at, add(mul(side, half), mul(n, -half))),
			add(at, add(mul(side, half), mul(n, half))),
			add(at, add(mul(side, -half), mul(n, half)))
		];
		addSlab(mesh, quad(root), quad(add(root, mul(fwd, len))));
	}
}

/** An eight-sided tube along a segment, closed at both ends. */
function addTube(mesh: MeshData, from: Vec3, to: Vec3, r0: number, r1: number, sides = 8): void {
	const axis = norm(sub(to, from));
	const up: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
	const a = norm(cross(axis, up));
	const b = cross(a, axis);
	const ring = (c: Vec3, r: number): Vec3[] =>
		Array.from({ length: sides }, (_, k) => {
			const ang = ((k + 0.5) / sides) * 2 * Math.PI;
			return add(c, add(mul(a, Math.cos(ang) * r), mul(b, Math.sin(ang) * r)));
		});
	addSlab(mesh, ring(from, r0), ring(to, r1));
}

/** A swept fin rooted along the hull at angle theta. */
function addFin(
	mesh: MeshData,
	theta: number,
	root: [number, number],
	tip: [number, number],
	span: number,
	thick: number
): void {
	const dir: Vec3 = [0, Math.sin(theta), Math.cos(theta)];
	const across: Vec3 = norm(cross([1, 0, 0], dir));
	const at = (t: number, out: number): Vec3 => {
		const base = hullPoint(t, theta, false);
		// Sink the root into the hull so no gap shows where the hull swells.
		return add(base, mul(dir, out - 30));
	};
	const r0 = at(root[0], 0),
		r1 = at(root[1], 0),
		t0 = at(tip[0], span),
		t1 = at(tip[1], span);
	const half = thick / 2,
		tipHalf = thick / 5;
	const side = (s: number): Vec3[] => [
		add(r0, mul(across, s * half)),
		add(r1, mul(across, s * half)),
		add(t1, mul(across, s * tipHalf)),
		add(t0, mul(across, s * tipHalf))
	];
	addSlab(mesh, side(-1), side(1));
}

/** One engine bell: dark outer skirt and a glowing throat (the texture strip past the hull). */
function addBell(mesh: MeshData, y: number, z: number, r: number, sides: number): void {
	const x0 = STERN_X - 30,
		x1 = LENGTH / 2,
		throat = STERN_X + 40;
	const ring = (x: number, rad: number) =>
		Array.from({ length: sides + 1 }, (_, k) => {
			const a = (k / sides) * 2 * Math.PI;
			return { p: [x, y + Math.sin(a) * rad, z + Math.cos(a) * rad] as Vec3, a };
		});
	const band = (
		inner: { p: Vec3; a: number }[],
		outer: { p: Vec3; a: number }[],
		sign: number,
		v: [number, number],
		u: number
	) => {
		const ids0 = inner.map(({ p, a }) =>
			mesh.vertex(p, [0, Math.sin(a) * sign, Math.cos(a) * sign], [u, v[0]])
		);
		const ids1 = outer.map(({ p, a }) =>
			mesh.vertex(p, [0, Math.sin(a) * sign, Math.cos(a) * sign], [u + 0.02, v[1]])
		);
		for (let k = 0; k < sides; k++) {
			// Outward-facing bands wind one way, the inner wall the other.
			if (sign > 0) {
				mesh.tri(ids0[k]!, ids1[k + 1]!, ids0[k + 1]!);
				mesh.tri(ids0[k]!, ids1[k]!, ids1[k + 1]!);
			} else {
				mesh.tri(ids0[k]!, ids0[k + 1]!, ids1[k + 1]!);
				mesh.tri(ids0[k]!, ids1[k + 1]!, ids1[k]!);
			}
		}
	};
	// Outer skirt, flaring to the exit.
	band(ring(x0, r * 0.86), ring(x1, r * 1.06), 1, [0.12, 0.3], ENGINE_U);
	// Inner wall, narrowing into the throat; it glows.
	band(ring(throat, r * 0.55), ring(x1 - 2, r * 0.98), -1, [0.62, 0.92], ENGINE_U);
	// The lip between them.
	band(ring(x1 - 2, r * 0.98), ring(x1, r * 1.06), 1, [0.3, 0.32], ENGINE_U);
	// The throat's white-hot disc.
	const c = mesh.vertex([throat, y, z], [1, 0, 0], [ENGINE_U + 0.01, 0.97]);
	const rim = ring(throat, r * 0.55).map(({ p }) =>
		mesh.vertex(p, [1, 0, 0], [ENGINE_U + 0.01, 0.93])
	);
	for (let k = 0; k < sides; k++) mesh.tri(c, rim[k]!, rim[k + 1]!);
}

/**
 * One jaw of the split prow: a closed loft from its rounded tip back into the
 * hull, flat on the side that faces the other jaw. `sign` 1 is the upper.
 */
function addJaw(mesh: MeshData, sign: 1 | -1, along: number, around: number): void {
	const tipX = sign > 0 ? BOW_X : BOW_X + 330;
	const rootX = HULL_X0 + 0.14 * HULL_LENGTH;
	const f = (k: number, th: number): Vec3 => {
		const x = tipX + (rootX - tipX) * k;
		// Tapers toward the tip, and rounds off over its first stretch.
		const grow = 0.55 + 0.45 * smooth(Math.min(k / 0.6, 1));
		const tip = k < 0.14 ? Math.sqrt(Math.max(0, 1 - (1 - k / 0.14) ** 2)) : 1;
		const w = (sign > 0 ? 226 : 206) * grow * tip;
		const h = (sign > 0 ? 112 : 96) * grow * tip;
		// Each jaw hangs off the mouth line, so its inner face stays put as it tapers.
		// The mouth opens toward the tip.
		const yc = sign * (12 + 34 * (1 - smooth(Math.min(k / 0.7, 1))) + h);
		const c = Math.cos(th),
			s = Math.sin(th);
		const inner = sign * s < 0;
		const n = inner ? 5 : 2.6;
		const z = w * Math.sign(c) * Math.abs(c) ** (2 / n);
		const y = h * Math.sign(s) * Math.abs(s) ** (2 / n);
		return [x, yc + y + section(0).y, z];
	};
	const ts = Array.from({ length: along + 1 }, (_, i) => (i / along) ** 1.3);
	loft(mesh, f, ts, around, (_t, th, p) => [jawU(p[0], sign), th / (2 * Math.PI)]);
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/** The command tower on the crown: a swept, faceted block and its bridge. */
function addTower(mesh: MeshData, t: number, detail: boolean): void {
	const { p } = frameAt(t, Math.PI / 2);
	const base = p[1] - 24;
	const deck = (x: number, y: number, half: number, wide: number): Vec3[] => [
		[x - half, y, -wide * 0.55],
		[x - half * 0.8, y, -wide],
		[x + half * 0.9, y, -wide],
		[x + half, y, 0],
		[x + half * 0.9, y, wide],
		[x - half * 0.8, y, wide],
		[x - half, y, wide * 0.55]
	];
	const x = p[0];
	addSlab(mesh, deck(x, base, 170, 58), deck(x + 46, base + 108, 92, 36));
	// The bridge, its window band lit (textures.ts paints the ring here).
	addSlab(mesh, deck(x + 30, base + 104, 58, 30), deck(x + 40, base + 130, 44, 24));
	if (detail) {
		// Sensor masts.
		addTube(mesh, [x + 70, base + 124, 0], [x + 90, base + 150, 0], 4, 2, 6);
		addTube(mesh, [x + 40, base + 126, 14], [x + 50, base + 146, 14], 3, 2, 6);
	}
}

export interface Lod {
	along: number;
	around: number;
	/** Turret count; 0 drops them. */
	turrets: number;
	bellSides: number;
	runnerAlong: number;
	runnerAround: number;
}

export const LOD0: Lod = {
	along: 196,
	around: 120,
	turrets: 44,
	bellSides: 18,
	runnerAlong: 110,
	runnerAround: 36
};
export const LOD1: Lod = {
	along: 64,
	around: 32,
	turrets: 0,
	bellSides: 8,
	runnerAlong: 30,
	runnerAround: 12
};

export function buildShip(lod: Lod): MeshData {
	const mesh = new MeshData();
	addHull(mesh, lod.along, lod.around);
	// The ventral keel: hangar decks under the hull.
	addRunner(mesh, 0.13, 0.84, lod.runnerAlong, lod.runnerAround, (t) => {
		const s = section(t);
		return { y: s.y - s.bottom * 0.84 - 40, w: s.w * 0.42, h: 92 };
	});
	// The dorsal spine.
	addRunner(
		mesh,
		0.16,
		0.9,
		lod.runnerAlong,
		Math.max(8, lod.runnerAround / 2),
		(t) => {
			const s = section(t);
			return { y: s.y + s.top * 0.97, w: 26, h: 44 };
		},
		3.2
	);
	// Lateral sponsons along the waist, under the groove's end.
	for (const z of [-1, 1]) {
		addRunner(
			mesh,
			0.5,
			0.8,
			Math.round(lod.runnerAlong / 2),
			Math.max(8, Math.round(lod.runnerAround / 2)),
			(t) => {
				const s = section(t);
				return { y: s.y - 30, w: 40, h: 54, z: z * (s.w * 0.96) };
			}
		);
	}
	// The split prow: an upper jaw running out to the bow, a shorter lower one.
	addJaw(mesh, 1, Math.round(lod.runnerAlong * 0.6), Math.round(lod.around / 2));
	addJaw(mesh, -1, Math.round(lod.runnerAlong * 0.6), Math.round(lod.around / 2));
	// Main guns in the mouth, between the jaws, run forward from the hull's nose.
	const sides = lod.turrets ? 10 : 6;
	for (const z of [-70, 70]) {
		const y = section(0).y;
		addTube(mesh, [HULL_X0 + 60, y, z], [BOW_X + 150, y, z], 22, 17, sides);
	}
	// The command tower.
	addTower(mesh, 0.3, lod.turrets > 0);
	// Two heavy guns on the upper forward hull.
	for (const off of [-0.24, 0.24]) {
		const th = Math.PI / 2 + off;
		const { p, n } = frameAt(0.17, th);
		const mount = add(p, mul(n, 10));
		addTube(mesh, add(mount, [90, 0, 0]), add(mount, [-60, 0, 0]), 34, 30, sides);
		addTube(mesh, add(mount, [-60, 0, 0]), add(mount, [-230, 0, 0]), 12, 11, lod.turrets ? 8 : 5);
	}
	// Fins: a tall swept dorsal pair, a shorter ventral pair.
	for (const s of [-1, 1]) {
		addFin(mesh, Math.PI / 2 + s * 0.6, [0.6, 0.95], [0.86, 0.995], 220, 20);
		addFin(mesh, (3 * Math.PI) / 2 + s * 0.74, [0.68, 0.95], [0.87, 0.99], 150, 16);
	}
	// Engines: a big centre bell inside a ring of six.
	const sy = section(1).y;
	addBell(mesh, sy, 0, 64, lod.bellSides);
	for (let k = 0; k < 6; k++) {
		const a = (k / 6) * 2 * Math.PI + Math.PI / 6;
		addBell(mesh, sy + Math.sin(a) * 108, Math.cos(a) * 118, 40, Math.max(6, lod.bellSides - 6));
	}
	// Turrets over the crown and shoulders, clear of the groove and the dome.
	const r = rng(0x7a11);
	for (let i = 0; i < lod.turrets; i++) {
		const t = 0.1 + r() * 0.74;
		const onTop = r() < 0.6;
		const theta = onTop
			? Math.PI / 2 + (r() - 0.5) * 1.0
			: (r() < 0.5 ? 0 : Math.PI) +
				(r() < 0.5 ? 1 : -1) * (0.25 + r() * 0.35) * (r() < 0.5 ? 1 : -1);
		const th = theta < 0 ? theta + 2 * Math.PI : theta;
		if (Math.abs(Math.sin(th) - GROOVE_AT) < 0.12 && grooveDepth(t) > 1) continue;
		if (Math.abs(t - 0.31) < 0.09 && Math.abs(th - Math.PI / 2) < 0.45) continue;
		if (Math.abs(t - 0.44) < 0.06 && Math.abs(th - Math.PI / 2) < 0.4) continue;
		addTurret(mesh, t, th, 11 + r() * 9, r() < 0.5);
	}
	return mesh;
}
