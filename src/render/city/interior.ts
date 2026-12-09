// A building's inside (#217), drawn from core/city/interior: floors and
// ceilings, the outer walls with their windows and street doors cut through,
// partitions, columns, ceiling lights and the stair. Engine-free like
// build.ts: interiorView.ts hands the arrays to Babylon.
//
// Built only when asked for, one building at a time, into one merged mesh
// in the city's cel shader and one for its glass: two draw calls, whatever
// the building. From inside, the city's own walls are back faces and cull
// away, so a window cut here looks straight out at the street.
import {
	SKIN,
	SLAB,
	minusRect,
	type Flight,
	type Interior,
	type Landing,
	type Partition,
	type PerimeterWall,
	type Rect,
	type StreetDoor,
	type XZ
} from '../../core/city/interior';
import { PALETTE, type Building } from '../../core/city/layout';
import { Geo, P, rgb, scaleRGB, type FaceStyle, type Pattern, type RGB } from './geometry';

export interface InteriorGeometry {
	readonly solid: Geo;
	readonly glass: Geo;
}

export interface InteriorOptions {
	/** The buildings' colours, '#rrggbb', indexed like core's PALETTE. */
	readonly palette?: readonly string[];
	/** Floors to draw, by index: all of them by default. */
	readonly floors?: readonly number[];
	/**
	 * Draw the street doors' leaves (the default). On foot (#222) they are
	 * left out: the doorways stand open for the pilot to walk through.
	 */
	readonly leaves?: boolean;
}

const C = {
	wall: rgb('#f2efe6'),
	partition: rgb('#e9e4d6'),
	spine: rgb('#d9d8cf'),
	reveal: rgb('#cfcabd'),
	ceiling: rgb('#ecebe4'),
	light: rgb('#fffbe6'),
	column: rgb('#d2cdbf'),
	tread: rgb('#c9c4b6'),
	riser: rgb('#a9a597'),
	soffit: rgb('#dcd8cc'),
	door: rgb('#56677a'),
	frame: rgb('#d9ddd8'),
	glass: rgb('#9fc4d6')
} as const;

/** Floor finish per plan: a lobby's stone, corridors' carpet, offices' pale vinyl. */
const FLOORS: Record<string, RGB> = {
	lobby: rgb('#d2cdbf'),
	shops: rgb('#d9d2c0'),
	corridor: rgb('#b8b0a0'),
	offices: rgb('#b4c0cb'),
	open: rgb('#cfccc4'),
	hall: rgb('#c9c2ae')
};

const face = (color: RGB, pattern: Pattern, extra: Partial<FaceStyle> = {}): FaceStyle => ({
	color,
	pattern,
	...extra
});

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const len = (p: XZ) => Math.hypot(p[0], p[1]);

/**
 * An upright quad from p to q, y0 to y1, turned to face `facing` (on plan).
 * u runs from whichever end it starts at; that is fine for plain faces.
 */
function panel(g: Geo, p: XZ, q: XZ, y0: number, y1: number, facing: XZ, style: FaceStyle) {
	const d = sub(q, p);
	// quad(a, b, c, d) faces cross(up, b - a) = (dz, 0, -dx).
	const out = d[1] * facing[0] - d[0] * facing[1] > 0;
	const [a, b] = out ? [p, q] : [q, p];
	g.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], style);
}

/** The holes' outline on a wall, as solid rectangles between them: metres along, and heights. */
export function solidPieces(
	length: number,
	y0: number,
	y1: number,
	holes: readonly { u0: number; u1: number; y0: number; y1: number }[]
): { u0: number; u1: number; y0: number; y1: number }[] {
	const cuts = new Set<number>([0, length]);
	for (const h of holes) {
		cuts.add(Math.max(0, Math.min(length, h.u0)));
		cuts.add(Math.max(0, Math.min(length, h.u1)));
	}
	const xs = [...cuts].sort((a, b) => a - b);
	const out: { u0: number; u1: number; y0: number; y1: number }[] = [];
	for (let i = 0; i + 1 < xs.length; i++) {
		const u0 = xs[i]!,
			u1 = xs[i + 1]!;
		if (u1 - u0 < 1e-6) continue;
		const here = holes
			.filter((h) => h.u0 <= u0 + 1e-6 && h.u1 >= u1 - 1e-6)
			.sort((a, b) => a.y0 - b.y0);
		let y = y0;
		for (const h of here) {
			if (h.y0 - y > 1e-3) out.push({ u0, u1, y0: y, y1: h.y0 });
			y = Math.max(y, h.y1);
		}
		if (y1 - y > 1e-3) out.push({ u0, u1, y0: y, y1 });
	}
	// Merge side by side pieces of the same height: a plain wall stays one quad.
	const merged: typeof out = [];
	for (const p of out) {
		const last = merged.find(
			(m) =>
				Math.abs(m.u1 - p.u0) < 1e-6 && Math.abs(m.y0 - p.y0) < 1e-6 && Math.abs(m.y1 - p.y1) < 1e-6
		);
		if (last) last.u1 = p.u1;
		else merged.push({ ...p });
	}
	return merged;
}

function perimeter(g: Geo, glass: Geo, w: PerimeterWall, style: FaceStyle) {
	const l = len(sub(w.b, w.a));
	const dir: XZ = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
	const inward: XZ = [-w.out[0], -w.out[1]];
	// The inside face, SKIN in from the facade.
	const at = (m: number, depth = SKIN): XZ => [
		w.a[0] + dir[0] * m + inward[0] * depth,
		w.a[1] + dir[1] * m + inward[1] * depth
	];
	for (const p of solidPieces(l, w.y0, w.y1, w.holes))
		panel(g, at(p.u0), at(p.u1), p.y0, p.y1, inward, style);
	const reveal = face(C.reveal, P.plain);
	for (const h of w.holes) {
		const door = w.doors.some(
			(d) => d.u0 >= h.u0 - 1e-6 && d.u1 <= h.u1 + 1e-6 && d.y0 <= h.y0 + 1e-6
		);
		// Jambs, head and sill: the wall's depth round each opening.
		panel(g, at(h.u0, SKIN), at(h.u0, 0.02), h.y0, h.y1, dir, reveal);
		panel(g, at(h.u1, SKIN), at(h.u1, 0.02), h.y0, h.y1, [-dir[0], -dir[1]], reveal);
		const head = [at(h.u0, SKIN), at(h.u1, SKIN), at(h.u1, 0.02), at(h.u0, 0.02)] as const;
		g.flat(head, h.y1, false, reveal);
		if (!door) g.flat(head, h.y0, true, reveal);
	}
	const pane = face(C.glass, P.plain, { ink: false });
	for (const p of w.glass) panel(glass, at(p.u0, 0.06), at(p.u1, 0.06), p.y0, p.y1, inward, pane);
}

/** A wall's run from a to b as boxes between its doorways, with a lintel over each. */
function partition(g: Geo, w: Partition, style: FaceStyle) {
	const l = len(sub(w.b, w.a));
	const t = w.thickness / 2;
	const along = Math.abs(w.a[1] - w.b[1]) < 1e-6;
	const piece = (m0: number, m1: number, y0: number, y1: number, under: boolean) => {
		const p = w.a[0] + ((w.b[0] - w.a[0]) * m0) / l,
			pz = w.a[1] + ((w.b[1] - w.a[1]) * m0) / l;
		const q = w.a[0] + ((w.b[0] - w.a[0]) * m1) / l,
			qz = w.a[1] + ((w.b[1] - w.a[1]) * m1) / l;
		const [x0, x1] = along ? [Math.min(p, q), Math.max(p, q)] : [p - t, p + t];
		const [z0, z1] = along ? [pz - t, pz + t] : [Math.min(pz, qz), Math.max(pz, qz)];
		g.box(x0, x1, y0, y1, z0, z1, style, style, { top: false, bottom: under });
	};
	let m = 0;
	for (const gap of [...w.gaps].sort((a, b) => a.from - b.from)) {
		if (gap.from - m > 1e-3) piece(m, gap.from, w.y0, w.y1, false);
		if (w.y1 - gap.top > 1e-3) piece(gap.from, gap.to, gap.top, w.y1, true);
		m = gap.to;
	}
	if (l - m > 1e-3) piece(m, l, w.y0, w.y1, false);
}

function flight(g: Geo, f: Flight) {
	const d = sub(f.to, f.from);
	const run = len(d);
	const dir: XZ = [d[0] / run, d[1] / run];
	const side: XZ = [-dir[1] * (f.width / 2), dir[0] * (f.width / 2)];
	const treads = f.steps - 1;
	const tread = run / treads;
	const rise = (f.y1 - f.y0) / f.steps;
	const point = (m: number, s: number): XZ => [
		f.from[0] + dir[0] * m + side[0] * s,
		f.from[1] + dir[1] * m + side[1] * s
	];
	const top = face(C.tread, P.plain);
	const front = face(C.riser, P.plain);
	// The riser up to the landing is the landing's own edge: drawing it here too would fight it (#311).
	for (let i = 0; i < f.steps - 1; i++) {
		const m = i * tread;
		// The riser up to tread i.
		panel(
			g,
			point(m, -1),
			point(m, 1),
			f.y0 + i * rise,
			f.y0 + (i + 1) * rise,
			[-dir[0], -dir[1]],
			front
		);
		if (i < treads)
			g.flat(
				[point(m, -1), point(m, 1), point(m + tread, 1), point(m + tread, -1)],
				f.y0 + (i + 1) * rise,
				true,
				top
			);
	}
	// The soffit under the flight: one slanted face, down, a slab's depth under
	// the nosings, so at each end it meets the landing's underside edge to edge.
	const a = point(0, -1),
		b = point(0, 1),
		c = point(run, 1),
		e = point(run, -1);
	const y0 = f.y0 - SLAB,
		y1 = f.y1 - SLAB;
	const soffit = face(C.soffit, P.plain);
	// Turn it to face down: quad's normal is cross(d - a, b - a).
	const pts: [number, number, number][] = [
		[a[0], y0, a[1]],
		[b[0], y0, b[1]],
		[c[0], y1, c[1]],
		[e[0], y1, e[1]]
	];
	const n = (p: number[], q: number[], r: number[]) => {
		const u = [r[0]! - p[0]!, r[1]! - p[1]!, r[2]! - p[2]!];
		const v = [q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!];
		return u[2]! * v[0]! - u[0]! * v[2]!;
	};
	if (n(pts[0]!, pts[1]!, pts[3]!) < 0) g.quad(pts[0]!, pts[1]!, pts[2]!, pts[3]!, soffit);
	else g.quad(pts[1]!, pts[0]!, pts[3]!, pts[2]!, soffit);
}

function landing(g: Geo, l: Landing) {
	const style = face(C.tread, P.plain);
	g.box(l.x0, l.x1, l.y - SLAB, l.y, l.z0, l.z1, face(C.soffit, P.plain), style, { bottom: true });
}

/** The street door as seen from outside: a leaf in the opening and a lintel over it. */
function streetDoor(g: Geo, d: StreetDoor) {
	const proud = 0.05;
	const a: XZ = [d.a[0] + d.out[0] * proud, d.a[1] + d.out[1] * proud];
	const b: XZ = [d.b[0] + d.out[0] * proud, d.b[1] + d.out[1] * proud];
	const leaf = d.shop ? face(C.glass, P.glass) : face(C.door, P.plain);
	panel(g, a, b, d.y0, d.y1, d.out, leaf);
	// A split down the middle: double doors.
	const m0: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
	const dir: XZ = [(b[0] - a[0]) * 0.012, (b[1] - a[1]) * 0.012];
	panel(
		g,
		[m0[0] - dir[0] + d.out[0] * 0.01, m0[1] - dir[1] + d.out[1] * 0.01],
		[m0[0] + dir[0] + d.out[0] * 0.01, m0[1] + dir[1] + d.out[1] * 0.01],
		d.y0,
		d.y1,
		d.out,
		face(C.frame, P.plain, { ink: false })
	);
}

export function buildInterior(
	inside: Interior,
	building: Building,
	{ palette = PALETTE, floors, leaves = true }: InteriorOptions = {}
): InteriorGeometry {
	const solid = new Geo();
	const glass = new Geo();
	const colours = palette.map(rgb);
	const wanted = floors ? new Set(floors) : null;
	const wall = face(C.wall, P.plain);
	const part = face(C.partition, P.plain);
	const spine = face(C.spine, P.plain);
	const ceiling = face(C.ceiling, P.plain);
	const light = face(C.light, P.light, { ink: false });
	const column = face(C.column, P.plain);
	inside.floors.forEach((f, k) => {
		if (wanted && !wanted.has(k)) return;
		// The core in the building's own colour, a little deeper: it reads as the way up.
		const core = face(scaleRGB(colours[building.parts[f.part]!.color] ?? C.wall, 0.92), P.plain);
		const floorFace = face(FLOORS[f.plan] ?? C.spine, P.roof);
		const surface = inset(f.outline, 0.02);
		for (const piece of minusRect(surface, f.floorHole)) solid.flat(piece, f.y, true, floorFace);
		for (const piece of minusRect(surface, f.ceilingHole))
			solid.flat(piece, f.ceiling, false, ceiling);
		for (const r of f.lights) lightPanel(solid, r, f.ceiling - 0.02, light);
		for (const w of f.perimeter) perimeter(solid, glass, w, wall);
		for (const w of f.walls)
			partition(solid, w, w.kind === 'core' ? core : w.kind === 'spine' ? spine : part);
		for (const [x, z] of f.columns)
			solid.box(x - 0.3, x + 0.3, f.y, f.ceiling, z - 0.3, z + 0.3, column, column, { top: false });
	});
	const levelIn = (y: number) =>
		!wanted ||
		inside.floors.some((f, k) => wanted.has(k) && y >= f.y - 0.01 && y <= f.ceiling + 0.4);
	for (const fl of inside.stair.flights) if (levelIn(fl.y0)) flight(solid, fl);
	for (const l of inside.stair.landings) if (levelIn(l.y - 0.1)) landing(solid, l);
	if (leaves && (!wanted || wanted.has(0))) for (const d of inside.doors) streetDoor(solid, d);
	return { solid, glass };
}

function lightPanel(g: Geo, r: Rect, y: number, style: FaceStyle) {
	g.flat(
		[
			[r.x0, r.z0],
			[r.x1, r.z0],
			[r.x1, r.z1],
			[r.x0, r.z1]
		],
		y,
		false,
		style
	);
}

/** The outline pulled in a hair, so floors never poke through the facade. */
function inset(poly: readonly XZ[], d: number): XZ[] {
	const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
	const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
	return poly.map(([x, z]) => {
		const l = Math.hypot(x - cx, z - cz) || 1;
		return [x - ((x - cx) / l) * d, z - ((z - cz) / l) * d] as XZ;
	});
}
