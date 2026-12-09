// The evacuation's shapes (#336): smoke puffs, small fires, suitcases, bags, a
// bike on its side, papers, a leaning sign, a half-down shutter, rubble and
// glass, all as flat triangle lists in the city's own palette. No Babylon here,
// so the counts are testable in node; evacuationView.ts gives them the prop
// shader's bands, ink and haze.
//
// Colours are RGBA: alpha 1 is lit in the shader's bands, alpha 0 is a light
// (a flame), drawn unlit.
import type { Debris, Evacuation, Puff, Smoke, Thing } from '../../core/city/evacuation';

export type RGB = readonly [number, number, number];
type V3 = readonly [number, number, number];

/** What one mesh is made of before ink.ts takes its creases. */
export class Soup {
	readonly positions: number[] = [];
	readonly colors: number[] = [];
	readonly indices: number[] = [];
	get triangles(): number {
		return this.indices.length / 3;
	}
	/** A triangle, turned to face away from `from` (the shape's centre), or toward it when `inward`. */
	tri(a: V3, b: V3, c: V3, color: RGB, alpha: number, from: V3, inward = false) {
		const ux = b[0] - a[0],
			uy = b[1] - a[1],
			uz = b[2] - a[2];
		const vx = c[0] - a[0],
			vy = c[1] - a[1],
			vz = c[2] - a[2];
		const nx = uy * vz - uz * vy,
			ny = uz * vx - ux * vz,
			nz = ux * vy - uy * vx;
		const out =
			nx * ((a[0] + b[0] + c[0]) / 3 - from[0]) +
				ny * ((a[1] + b[1] + c[1]) / 3 - from[1]) +
				nz * ((a[2] + b[2] + c[2]) / 3 - from[2]) >
			0;
		const flip = out === inward;
		const base = this.positions.length / 3;
		for (const p of flip ? [a, c, b] : [a, b, c]) {
			this.positions.push(p[0], p[1], p[2]);
			this.colors.push(color[0], color[1], color[2], alpha);
		}
		this.indices.push(base, base + 1, base + 2);
	}
}

/** Where a shape stands: tilted about x then z, turned about y, scaled, moved. */
export interface Frame {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw?: number;
	readonly rx?: number;
	readonly rz?: number;
	readonly s?: number;
}

function place(f: Frame, p: V3): V3 {
	const s = f.s ?? 1;
	let [x, y, z] = [p[0] * s, p[1] * s, p[2] * s];
	if (f.rx) {
		const c = Math.cos(f.rx),
			n = Math.sin(f.rx);
		[y, z] = [y * c - z * n, y * n + z * c];
	}
	if (f.rz) {
		const c = Math.cos(f.rz),
			n = Math.sin(f.rz);
		[x, y] = [x * c - y * n, x * n + y * c];
	}
	const c = Math.cos(f.yaw ?? 0),
		n = Math.sin(f.yaw ?? 0);
	return [f.x + c * x + n * z, f.y + y, f.z - n * x + c * z];
}

function box(
	g: Soup,
	f: Frame,
	[x0, x1]: readonly [number, number],
	[y0, y1]: readonly [number, number],
	[z0, z1]: readonly [number, number],
	color: RGB,
	alpha = 1
) {
	const c: V3[] = [
		[x0, y0, z0],
		[x1, y0, z0],
		[x1, y1, z0],
		[x0, y1, z0],
		[x0, y0, z1],
		[x1, y0, z1],
		[x1, y1, z1],
		[x0, y1, z1]
	];
	const w = c.map((p) => place(f, p));
	const mid = place(f, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]);
	const quads = [
		[0, 1, 2, 3],
		[5, 4, 7, 6],
		[4, 0, 3, 7],
		[1, 5, 6, 2],
		[3, 2, 6, 7],
		[4, 5, 1, 0]
	] as const;
	for (const [a, b, d, e] of quads) {
		g.tri(w[a]!, w[b]!, w[d]!, color, alpha, mid);
		g.tri(w[a]!, w[d]!, w[e]!, color, alpha, mid);
	}
}

/** An upright prism of `sides` sides, caps and all. */
function prism(
	g: Soup,
	f: Frame,
	cx: number,
	cz: number,
	r: number,
	[y0, y1]: readonly [number, number],
	sides: number,
	color: RGB,
	alpha = 1
) {
	const ring = (y: number) =>
		Array.from({ length: sides }, (_, i): V3 => {
			const a = (i / sides) * Math.PI * 2;
			return place(f, [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
		});
	const lo = ring(y0),
		hi = ring(y1);
	const mid = place(f, [cx, (y0 + y1) / 2, cz]);
	const bottom = place(f, [cx, y0, cz]),
		top = place(f, [cx, y1, cz]);
	for (let i = 0; i < sides; i++) {
		const j = (i + 1) % sides;
		g.tri(lo[i]!, lo[j]!, hi[j]!, color, alpha, mid);
		g.tri(lo[i]!, hi[j]!, hi[i]!, color, alpha, mid);
		g.tri(bottom, lo[j]!, lo[i]!, color, alpha, mid);
		g.tri(top, hi[i]!, hi[j]!, color, alpha, mid);
	}
}

/** A cone of `sides` sides on the ground of the frame, no base: a flame. */
function cone(
	g: Soup,
	f: Frame,
	cx: number,
	cz: number,
	r: number,
	height: number,
	sides: number,
	color: RGB
) {
	const apex = place(f, [cx, height, cz]);
	const mid = place(f, [cx, height / 3, cz]);
	const ring = Array.from({ length: sides }, (_, i): V3 => {
		const a = (i / sides) * Math.PI * 2;
		return place(f, [cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r]);
	});
	for (let i = 0; i < sides; i++) g.tri(ring[i]!, ring[(i + 1) % sides]!, apex, color, 0, mid);
}

const T = (1 + Math.sqrt(5)) / 2;
const ICO: readonly V3[] = (
	[
		[-1, T, 0],
		[1, T, 0],
		[-1, -T, 0],
		[1, -T, 0],
		[0, -1, T],
		[0, 1, T],
		[0, -1, -T],
		[0, 1, -T],
		[T, 0, -1],
		[T, 0, 1],
		[-T, 0, -1],
		[-T, 0, 1]
	] as V3[]
).map((v) => {
	const l = Math.hypot(...v);
	return [v[0] / l, v[1] / l, v[2] / l] as V3;
});
const ICO_FACES: readonly (readonly [number, number, number])[] = [
	[0, 11, 5],
	[0, 5, 1],
	[0, 1, 7],
	[0, 7, 10],
	[0, 10, 11],
	[1, 5, 9],
	[5, 11, 4],
	[11, 10, 2],
	[10, 7, 6],
	[7, 1, 8],
	[3, 9, 4],
	[3, 4, 2],
	[3, 2, 6],
	[3, 6, 8],
	[3, 8, 9],
	[4, 9, 5],
	[2, 4, 11],
	[6, 2, 10],
	[8, 6, 7],
	[9, 8, 1]
];

/** A twenty-sided blob, rx wide and ry tall: a puff, a bag, a stone. `grow` fattens it (the ink's hull). */
function blob(
	g: Soup,
	f: Frame,
	rx: number,
	ry: number,
	color: RGB,
	alpha = 1,
	grow = 0,
	inward = false
) {
	const w = ICO.map((v) => place(f, [v[0] * (rx + grow), v[1] * (ry + grow), v[2] * (rx + grow)]));
	const mid = place(f, [0, 0, 0]);
	for (const [a, b, c] of ICO_FACES) g.tri(w[a]!, w[b]!, w[c]!, color, alpha, mid, inward);
}

export const SMOKE_GREYS: readonly RGB[] = [
	[0.9, 0.91, 0.95],
	[0.75, 0.77, 0.84],
	[0.6, 0.62, 0.72]
];
/** The ink round a puff: the city's line colour (the shader inks at 0.32 of the face). */
export const SMOKE_INK: RGB = [0.24, 0.26, 0.36];
const FLAME: readonly RGB[] = [
	[1, 0.5, 0.14],
	[1, 0.74, 0.2],
	[1, 0.95, 0.6]
];
const SCORCH: RGB = [0.3, 0.3, 0.36];
const RUBBLE: readonly RGB[] = [
	[0.82, 0.77, 0.69],
	[0.68, 0.69, 0.74],
	[0.88, 0.7, 0.62]
];
const GLASS: RGB = [0.72, 0.92, 1];
const BRIGHT: readonly RGB[] = [
	[0.95, 0.42, 0.4],
	[0.36, 0.66, 0.88],
	[0.98, 0.82, 0.36],
	[0.46, 0.8, 0.64],
	[0.76, 0.56, 0.88]
];
const DARK: RGB = [0.26, 0.28, 0.35];
const PAPER: RGB = [0.97, 0.96, 0.9];

/** How a column's puffs are split: one soup per drift group, plus the ink's hull round each. */
export interface SmokeGeometry {
	readonly puffs: readonly [Soup, Soup, Soup];
	readonly hulls: readonly [Soup, Soup, Soup];
}

/** The puffs' ink hull stands this far (m) off the puff, on top of a share of its size. */
const HULL = { fixed: 0.5, share: 0.09 } as const;

export function smokeGeometry(smokes: readonly Smoke[]): SmokeGeometry {
	const puffs = [new Soup(), new Soup(), new Soup()] as const;
	const hulls = [new Soup(), new Soup(), new Soup()] as const;
	for (const s of smokes) for (const p of s.puffs) addPuff(puffs[p.tier], hulls[p.tier], p);
	return { puffs, hulls };
}

function addPuff(into: Soup, hull: Soup, p: Puff) {
	const f: Frame = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
	blob(into, f, p.rx, p.ry, SMOKE_GREYS[p.grey]!, 1);
	blob(hull, f, p.rx, p.ry, SMOKE_INK, 0, HULL.fixed + p.rx * HULL.share);
}

/** One fire: its flames' triangles, standing at the origin; the view moves and flickers it. */
export function fireGeometry(index: number): Soup {
	const g = new Soup();
	// A few cones, the tallest in the middle, bright inside.
	const spec: [number, number, number, number, number][] = [
		[0, 0, 0.62, 2.1, 0],
		[0.45, 0.2, 0.42, 1.4, 0],
		[-0.4, -0.3, 0.46, 1.6, 0],
		[0.1, -0.5, 0.34, 1.1, 0],
		[0, 0, 0.36, 1.5, 1],
		[0.35, 0.2, 0.24, 0.9, 1],
		[0, 0, 0.18, 0.95, 2]
	];
	spec.forEach(([x, z, r, h, c], i) => {
		const wobble = ((index * 7 + i * 3) % 5) * 0.04;
		// Small, but big enough to read from the street.
		cone(
			g,
			{ x: 0, y: 0, z: 0, yaw: i * 0.4 },
			x * 1.5,
			z * 1.5,
			r * 1.5,
			h * 1.5 * (1 + wobble),
			6,
			FLAME[c]!
		);
	});
	return g;
}

/** The scorch under a fire, the rubble and glass round it, and every left-behind thing: one static soup. */
export function propGeometry(evac: Evacuation): Soup {
	const g = new Soup();
	for (const s of evac.smokes) addScorch(g, s);
	for (const d of evac.debris) addDebris(g, d);
	for (const t of evac.things) addThing(g, t);
	return g;
}

function addScorch(g: Soup, s: Smoke) {
	const r = s.kind === 'car' ? 2.9 : 3.2;
	prism(g, { x: s.x, y: 0, z: s.z }, 0, 0, r, [0.03, 0.05], 10, SCORCH);
	if (s.kind === 'crater')
		prism(g, { x: s.x, y: 0, z: s.z }, 0, 0, r * 0.45, [0.05, 0.07], 8, DARK);
}

function addDebris(g: Soup, d: Debris) {
	if (d.kind === 'rubble') {
		const f: Frame = { x: d.x, y: d.size * 0.28, z: d.z, yaw: d.yaw };
		blob(g, f, d.size * 0.55, d.size * 0.4, RUBBLE[Math.floor(d.size * 7) % RUBBLE.length]!);
		return;
	}
	// A shard: a flat chip, a little off the ground.
	const f: Frame = { x: d.x, y: 0.04, z: d.z, yaw: d.yaw };
	box(g, f, [-d.size / 2, d.size / 2], [0, 0.025], [-d.size / 3, d.size / 3], GLASS);
}

function addThing(g: Soup, t: Thing) {
	const f: Frame = { x: t.x, y: t.y, z: t.z, yaw: t.yaw };
	const bright = BRIGHT[Math.floor(t.variant * 5) % BRIGHT.length]!;
	switch (t.kind) {
		case 'suitcase': {
			// Lying flat or stood on its end, handle up: toy-sized, to read from the street.
			const s = 1.35;
			if (t.variant < 0.5) {
				box(g, { ...f, s }, [-0.32, 0.32], [0, 0.24], [-0.21, 0.21], bright);
				box(g, { ...f, s }, [-0.1, 0.1], [0.24, 0.29], [-0.025, 0.025], DARK);
			} else {
				box(g, { ...f, s }, [-0.21, 0.21], [0, 0.6], [-0.12, 0.12], bright);
				box(g, { ...f, s }, [-0.07, 0.07], [0.6, 0.66], [-0.025, 0.025], DARK);
			}
			return;
		}
		case 'bag': {
			blob(g, { ...f, y: f.y + 0.2, s: 1.3 }, 0.42, 0.22, bright);
			box(g, { ...f, y: f.y + 0.34, s: 1.3 }, [-0.32, 0.32], [0, 0.03], [-0.04, 0.04], DARK);
			return;
		}
		case 'papers': {
			for (let i = 0; i < 4; i++) {
				const a = t.variant * 9 + i * 1.9;
				const p: Frame = {
					x: t.x + Math.cos(a) * 0.55 * (i % 3 === 0 ? 0.3 : 1),
					y: t.y + 0.015 + i * 0.004,
					z: t.z + Math.sin(a) * 0.55 * (i % 3 === 0 ? 0.3 : 1),
					yaw: a * 2.3
				};
				box(g, p, [-0.17, 0.17], [0, 0.012], [-0.12, 0.12], PAPER);
			}
			return;
		}
		case 'bike': {
			// On its side: both wheels flat on the ground, the frame between them.
			const s = 1.25;
			const frame = BRIGHT[Math.floor(t.variant * 5) % BRIGHT.length]!;
			prism(g, { ...f, s }, -0.55, 0, 0.34, [0.02, 0.09], 8, DARK);
			prism(g, { ...f, s }, 0.55, 0, 0.34, [0.02, 0.09], 8, DARK);
			prism(g, { ...f, s }, -0.55, 0, 0.1, [0.09, 0.13], 6, [0.8, 0.82, 0.88]);
			prism(g, { ...f, s }, 0.55, 0, 0.1, [0.09, 0.13], 6, [0.8, 0.82, 0.88]);
			box(g, { ...f, s }, [-0.5, 0.5], [0.09, 0.14], [-0.04, 0.04], frame);
			box(
				g,
				{ ...f, yaw: (t.yaw ?? 0) + 0.5, s },
				[-0.02, 0.4],
				[0.09, 0.14],
				[-0.04, 0.04],
				frame
			);
			box(g, { ...f, s }, [0.45, 0.58], [0.1, 0.17], [-0.3, 0.3], DARK);
			return;
		}
		case 'sign': {
			// A road sign knocked askew: its post leaning hard, the board canted.
			const lean: Frame = { ...f, rz: 0.5 + t.variant * 0.25, s: 1.1 };
			box(g, lean, [-0.05, 0.05], [0, 2.4], [-0.05, 0.05], [0.66, 0.7, 0.76]);
			box(g, lean, [-0.45, 0.45], [2.2, 2.85], [-0.04, 0.12], [0.3, 0.58, 0.88]);
			box(g, lean, [-0.33, 0.33], [2.3, 2.75], [0.12, 0.14], [0.97, 0.97, 0.94]);
			return;
		}
		case 'shutter': {
			// Against a shopfront, +z out from the wall: rolled up above, half down.
			const slat: RGB = [0.66, 0.72, 0.82];
			box(g, f, [-1.6, 1.6], [3.55, 3.95], [0, 0.4], [0.5, 0.56, 0.68]);
			for (let i = 0; i < 5; i++)
				box(g, f, [-1.5, 1.5], [3.55 - 0.3 * (i + 1), 3.55 - 0.3 * i - 0.02], [0.05, 0.15], slat);
			box(g, f, [-1.55, 1.55], [1.95, 2.1], [0.03, 0.2], [0.98, 0.8, 0.34]);
			box(g, f, [-1.6, -1.5], [1.95, 3.55], [0, 0.22], [0.5, 0.56, 0.68]);
			box(g, f, [1.5, 1.6], [1.95, 3.55], [0, 0.22], [0.5, 0.56, 0.68]);
			return;
		}
	}
}

/** Every triangle the evacuation draws on its own (the kit cars are counted with the kits). */
export function evacuationTriangles(evac: Evacuation): number {
	const smoke = smokeGeometry(evac.smokes);
	return (
		[...smoke.puffs, ...smoke.hulls].reduce((n, s) => n + s.triangles, 0) +
		evac.smokes.reduce((n, _s, i) => n + fireGeometry(i).triangles, 0) +
		propGeometry(evac).triangles
	);
}
