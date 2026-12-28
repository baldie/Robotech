// A building's inside (#217), drawn from core/city/interior: floors and
// ceilings, the outer walls with their windows and street doors cut through,
// partitions, columns, ceiling lights and the stair. Engine-free like
// build.ts: interiorView.ts hands the arrays to Babylon.
//
// Built only when asked for, one building at a time, into one merged mesh
// in the city's cel shader and one for its glass: two draw calls, whatever
// the building. From inside, the city's own walls are back faces and cull
// away, so a window cut here looks straight out at the street.
import { isHomeId } from '../../core/earth/homePrefabs';
import { FIGHT_GAP } from '../coplanar';
import {
	hasLeaves,
	CAR_HEIGHT,
	CORE_WALL,
	SKIN,
	PANE_DEPTH,
	REVEAL_FRONT,
	paneQuad,
	SLAB,
	cellsAround,
	ceilingAt,
	minusRects,
	type Floor,
	type Flight,
	type Interior,
	type Landing,
	type OpenWell,
	type Partition,
	type PerimeterWall,
	type Rail,
	type Rect,
	type RoofExit,
	type Span,
	type StreetDoor,
	type XZ
} from '../../core/city/interior';
import { PALETTE, type Building } from '../../core/city/layout';
import type { Lift } from '../../core/city/lifts';
import { litPane, type CityLights } from './cityLights';
import { Geo, P, rgb, scaleRGB, type FaceStyle, type Pattern, type RGB } from './geometry';

export interface InteriorGeometry {
	readonly solid: Geo;
	readonly glass: Geo;
	/**
	 * Where each drawn floor's ceiling lights are in `solid` (#626): floor
	 * `floor`'s lights in order, LIGHT_VERTICES vertices each from `start`,
	 * so a light can be put out in place.
	 */
	readonly lights: readonly LightRun[];
}

/** One floor's ceiling lights in the solid mesh (#626). */
export interface LightRun {
	readonly floor: number;
	readonly start: number;
	readonly count: number;
}

/** Vertices in one ceiling light's panel. */
export const LIGHT_VERTICES = 4;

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
	/**
	 * A lobby seen from the street through its open door (#410): the walls
	 * without their windows' reveals or panes, the city's own glass in front.
	 */
	readonly lite?: boolean;
	/** City lights (#2443): which panes are lit, in the pane faces' seed (WARM_STEP a tone). Absent: none. */
	readonly lights?: CityLights | undefined;
}

/** A lit pane's seed is this times litPane's answer: 0, unlit; the pane's shader reads it back. */
export const WARM_STEP = 0.25;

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
	glass: rgb('#9fc4d6'),
	/** Rails (#409): a pale barred panel under a darker handrail. */
	bars: rgb('#c9cdd0'),
	handrail: rgb('#7d868b'),
	/** The lift's car (#571): the shaft's insides, a pale brushed steel, so its open doorway reads as one. */
	car: rgb('#c4c8c6')
} as const;

/**
 * What the walls of a house left for years were painted (#2892), faded: the
 * outer walls' and the inside walls'. Taste call (materials, colour-lighting):
 * guesses, not yet seen by David (Taste.md).
 */
const PAINTS = (
	[
		['#c9cbb4', '#b9bd9f'],
		['#d8c9ae', '#c9b48f'],
		['#b9c6c9', '#a3b4ba'],
		['#d3b9ad', '#c4a294'],
		['#cfc6b8', '#a9b59f'],
		['#d6cfb4', '#b7a3a0'],
		['#bcc4b9', '#cdbfa2'],
		['#cdbfc0', '#a9a7b3']
	] as const
).map(([wall, part]) => ({ wall: rgb(wall), part: rgb(part) }));

/** A house's paints, a storey each, from its seed: none twice in a house. */
export function fadedPaint(seed: number): readonly (typeof PAINTS)[number][] {
	const from = (Math.imul(seed ^ 0x2892, 0x9e3779b1) >>> 0) % PAINTS.length;
	return [0, 3, 6].map((step) => PAINTS[(from + step) % PAINTS.length]!);
}

/** The Earth town's homes' (#2912): their models' own inner walls' (tools/assets/homes INSIDE), and a shade off it. Taste (materials): a guess. */
const HOME_PAINT = [{ wall: rgb('#cfc6ae'), part: rgb('#c4baa2') }] as const;

/** Floor finish per plan: a lobby's stone, corridors' carpet, offices' pale vinyl. */
const FLOORS: Record<string, RGB> = {
	lobby: rgb('#d2cdbf'),
	shops: rgb('#d9d2c0'),
	corridor: rgb('#b8b0a0'),
	offices: rgb('#b4c0cb'),
	open: rgb('#cfccc4'),
	hall: rgb('#c9c2ae'),
	// A depot's bunker (#1074): bare concrete. Taste: materials, a guess not yet seen by David.
	bunker: rgb('#a3a39b')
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

/** A surface's extent, for the ink: metres along it and world heights. */
interface InkFrame {
	readonly u0: number;
	readonly u1: number;
	readonly v0: number;
	readonly v1: number;
}

/**
 * `panel`, as one piece of a larger surface (#408): p and q stand `mp` and
 * `mq` metres along it, and the ink rings the surface, not the piece. The
 * shader inks every face's border, so a wall drawn in pieces round its
 * openings showed a dark line wherever one piece met the next.
 */
function framedPanel(
	g: Geo,
	p: XZ,
	q: XZ,
	mp: number,
	mq: number,
	y0: number,
	y1: number,
	facing: XZ,
	style: FaceStyle,
	frame: InkFrame
) {
	const d = sub(q, p);
	const out = d[1] * facing[0] - d[0] * facing[1] > 0;
	const [a, b, ma, mb] = out ? [p, q, mp, mq] : [q, p, mq, mp];
	const ua = ma - frame.u0,
		ub = mb - frame.u0,
		va = y0 - frame.v0,
		vb = y1 - frame.v0;
	g.quad(
		[a[0], y0, a[1]],
		[b[0], y0, b[1]],
		[b[0], y1, b[1]],
		[a[0], y1, a[1]],
		style,
		[
			[ua, va],
			[ub, va],
			[ub, vb],
			[ua, vb]
		],
		[frame.u1 - frame.u0, frame.v1 - frame.v0]
	);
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

/**
 * A window's pane (#650): its colour is the room side's, as #217 drew it; its
 * pattern and shops flag say which of the city's glass it stands in for, so
 * from the street (Every building inside, #629) it takes that glass's tint
 * (interiorView PANE_FRAGMENT): the shopfronts' on a shop floor, the curtain
 * wall's, or the facade's windows'.
 */
export function paneStyle(building: Building, part: number, level: number): FaceStyle {
	const p = building.parts[part];
	const shops = !!p?.shops && level === 0;
	return face(C.glass, p ? P[p.facade] : P.plain, { ink: false, shops });
}

/** How far under the ceiling a window head flush with it is drawn (#428). */
export const HEAD_DROP = 0.002;

function perimeter(
	g: Geo,
	glass: Geo,
	w: PerimeterWall,
	style: FaceStyle,
	ceiling: number,
	lite = false,
	pane: FaceStyle = face(C.glass, P.plain, { ink: false }),
	/** A storey under this one (paneQuad). */
	storeyBelow = false,
	/** The pane at (u, y), the facade's u: its look, lit or not (#2443). */
	lit: ((u: number, y: number) => number) | null = null
) {
	const l = len(sub(w.b, w.a));
	const dir: XZ = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
	const inward: XZ = [-w.out[0], -w.out[1]];
	// The inside face, SKIN in from the facade.
	const at = (m: number, depth = SKIN): XZ => [
		w.a[0] + dir[0] * m + inward[0] * depth,
		w.a[1] + dir[1] * m + inward[1] * depth
	];
	// One ink frame for the whole wall: the openings are ringed by their reveals,
	// not by the pieces' edges running on up to the ceiling (#408).
	const whole: InkFrame = { u0: 0, u1: l, v0: w.y0, v1: w.y1 };
	// Under a slanted roof (#714) the wall's top is a line: everything stops there.
	const slant = w.top;
	const line = slant
		? (u: number) => slant[0] + ((slant[1] - slant[0]) * u) / l - HEAD_DROP
		: () => Infinity;
	const below = (u: number, y: number) => Math.min(y, line(u));
	for (const p of solidPieces(l, w.y0, w.y1, w.holes)) {
		if (!slant) {
			framedPanel(g, at(p.u0), at(p.u1), p.u0, p.u1, p.y0, p.y1, inward, style, whole);
			continue;
		}
		const cut = clipUnder(p, line);
		if (cut.length >= 3) uprightPoly(g, cut, at, inward, style, whole);
	}
	if (!lite) {
		const reveal = face(C.reveal, P.plain);
		for (const h of w.holes) {
			const door = w.doors.some(
				(d) => d.u0 >= h.u0 - 1e-6 && d.u1 <= h.u1 + 1e-6 && d.y0 <= h.y0 + 1e-6
			);
			// A head within FIGHT_GAP under the ceiling is the ceiling's: the slab
			// reaches over it to REVEAL_FRONT, and a head drawn there lay too near
			// its plane and fought it (#1531; it dropped a hair under, #428). The
			// jambs run on up to the ceiling.
			const atCeiling = !slant && h.y1 <= ceiling + 1e-6 && ceiling - h.y1 < FIGHT_GAP;
			const y1 = atCeiling ? ceiling : h.y1;
			// Jambs, head and sill: the wall's depth round each opening.
			const t0 = below(h.u0, y1),
				t1 = below(h.u1, y1);
			if (t0 - h.y0 > 1e-3) panel(g, at(h.u0, SKIN), at(h.u0, REVEAL_FRONT), h.y0, t0, dir, reveal);
			if (t1 - h.y0 > 1e-3)
				panel(g, at(h.u1, SKIN), at(h.u1, REVEAL_FRONT), h.y0, t1, [-dir[0], -dir[1]], reveal);
			const head = [
				at(h.u0, SKIN),
				at(h.u1, SKIN),
				at(h.u1, REVEAL_FRONT),
				at(h.u0, REVEAL_FRONT)
			] as const;
			// A pane the slanted roof cuts across has none: the roof's underside closes it.
			if (!atCeiling && h.y1 <= Math.min(line(h.u0), line(h.u1))) g.flat(head, h.y1, false, reveal);
			// A sill, but not at the floor: there the floor is the sill, and a second face would fight it.
			// Under a slant only as far along as the roof's underside is over it.
			if (!door && h.y0 - w.y0 > 1e-3) {
				const [s0, s1] = sillSpan(h, line);
				if (s1 - s0 > 1e-3)
					g.flat(
						[at(s0, SKIN), at(s1, SKIN), at(s1, REVEAL_FRONT), at(s0, REVEAL_FRONT)],
						h.y0,
						true,
						reveal
					);
			}
		}
	}
	// Each pane reaches into the frame round it (#933, paneQuad), in front of the reveals.
	// None where a bridge's end stands against the wall outside (#1531, `behind`).
	for (const g0 of w.glass) {
		const on = lit?.(w.u0 + ((g0.u0 + g0.u1) / 2) * w.uScale, (g0.y0 + g0.y1) / 2) ?? 0;
		const look = on ? { ...pane, seed: on * WARM_STEP } : pane;
		for (const p of spansLess(paneQuad(w, g0, storeyBelow), w.behind ?? [])) {
			if (!slant) {
				panel(glass, at(p.u0, PANE_DEPTH), at(p.u1, PANE_DEPTH), p.y0, p.y1, inward, look);
				continue;
			}
			const cut = clipUnder(p, line);
			if (cut.length >= 3)
				uprightPoly(glass, cut, (m) => at(m, PANE_DEPTH), inward, look, {
					u0: p.u0,
					u1: p.u1,
					v0: p.y0,
					v1: p.y1
				});
		}
	}
}

/** `r` less every one of `cuts`: the rectangles left, none overlapping (#1531). */
export function spansLess(r: Span, cuts: readonly Span[]): Span[] {
	let left: Span[] = [r];
	for (const c of cuts) {
		const next: Span[] = [];
		for (const p of left) {
			if (c.u0 >= p.u1 || c.u1 <= p.u0 || c.y0 >= p.y1 || c.y1 <= p.y0) {
				next.push(p);
				continue;
			}
			const u0 = Math.max(p.u0, c.u0),
				u1 = Math.min(p.u1, c.u1);
			if (p.u0 < u0) next.push({ ...p, u1: u0 });
			if (u1 < p.u1) next.push({ ...p, u0: u1 });
			if (p.y0 < c.y0) next.push({ u0, u1, y0: p.y0, y1: c.y0 });
			if (c.y1 < p.y1) next.push({ u0, u1, y0: c.y1, y1: p.y1 });
		}
		left = next;
	}
	return left.filter((p) => p.u1 - p.u0 > 1e-4 && p.y1 - p.y0 > 1e-4);
}

/** Where along a hole its sill is under a straight line `top(u)` (#714): its whole width when no line cuts it. */
function sillSpan(
	h: { readonly u0: number; readonly u1: number; readonly y0: number },
	top: (u: number) => number
): [number, number] {
	const a = top(h.u0) - h.y0,
		b = top(h.u1) - h.y0;
	if (a >= 0 && b >= 0) return [h.u0, h.u1];
	if (a < 0 && b < 0) return [h.u0, h.u0];
	const c = h.u0 + ((h.u1 - h.u0) * a) / (a - b);
	return a >= 0 ? [h.u0, c] : [c, h.u1];
}

/**
 * A rectangle on a wall (metres along it, heights) less what stands over a
 * line `top(u)`: its corners, in order round it, as [u, y] (#714). Empty
 * when the line runs under it all.
 */
export function clipUnder(
	r: { readonly u0: number; readonly u1: number; readonly y0: number; readonly y1: number },
	top: (u: number) => number
): [number, number][] {
	const ring: [number, number][] = [
		[r.u0, r.y0],
		[r.u1, r.y0],
		[r.u1, r.y1],
		[r.u0, r.y1]
	];
	const inside = (p: readonly [number, number]) => p[1] <= top(p[0]) + 1e-9;
	const out: [number, number][] = [];
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i]!,
			b = ring[(i + 1) % ring.length]!;
		const ia = inside(a),
			ib = inside(b);
		if (ia) out.push(a);
		if (ia !== ib) {
			// Where a-b crosses the line: the line is straight, so solve for t.
			const fa = a[1] - top(a[0]),
				fb = b[1] - top(b[0]);
			const t = fa / (fa - fb);
			out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	// Drop corners that coincide (a line through a corner), and slivers.
	const kept = out.filter((p, i) => {
		const q = out[(i + 1) % out.length]!;
		return Math.abs(p[0] - q[0]) > 1e-6 || Math.abs(p[1] - q[1]) > 1e-6;
	});
	return kept.length >= 3 ? kept : [];
}

/** An upright polygon on a wall ([u, y] corners, `at(u)` on plan) facing `facing`, inked round `frame`. */
function uprightPoly(
	g: Geo,
	corners: readonly (readonly [number, number])[],
	at: (u: number) => XZ,
	facing: XZ,
	style: FaceStyle,
	frame: InkFrame
) {
	const pts = corners.map(([u, y]): V3 => {
		const p = at(u);
		return [p[0], y, p[1]];
	});
	const uvs = corners.map(([u, y]): [number, number] => [u - frame.u0, y - frame.v0]);
	// The ring runs anticlockwise in (u, y); it faces +u x up, turned round if that is not `facing`.
	const a = at(0),
		b = at(1);
	const out = (b[1] - a[1]) * facing[0] - (b[0] - a[0]) * facing[1] > 0;
	const size: [number, number] = [frame.u1 - frame.u0, frame.v1 - frame.v0];
	if (out) g.poly(pts, style, uvs, size);
	else g.poly([...pts].reverse(), style, [...uvs].reverse(), size);
}

/** Where a floor's walls may draw: up to its ceiling, and which side of a shaft or headhouse. */
interface WallSpan {
	/** The floor's ceiling: a face stops here, the rest is in the slab. */
	readonly ceiling: number;
	/** The lift's shaft (#465) on plan: its walls' faces into it are the car's (#571), in `car`. */
	readonly shaft?: Rect | null;
	readonly car?: FaceStyle;
	/** Only the faces into this: the headhouse's walls (#409), whose outsides the city draws. */
	readonly inwardOnly?: Rect;
	/**
	 * Its top drawn too: under a vault (#714) a wall stops short of the roof,
	 * seen from over it. Each top goes here, to be welded with the floor's
	 * others (`drawCaps`, #745).
	 */
	readonly caps?: Cap[];
}

/** A wall's top under a vault (#714), waiting to be welded to its neighbours'. */
interface Cap {
	readonly poly: XZ[];
	readonly y: number;
	readonly style: FaceStyle;
}

/**
 * The floor's wall tops under a vault, and the lift's lid (#714), T-junction
 * free (#745). A wall butting on another's face leaves its top's corners part
 * way along the other's edge: pinholes along the line, open to the roof. Each
 * such corner is added to the edge it lies on, as a floor's are (`weld`), and
 * each top fanned from its centre, so no triangle's edge runs past one
 * whichever of its sides others meet.
 */
function drawCaps(g: Geo, caps: readonly Cap[]) {
	const byY = new Map<number, Cap[]>();
	for (const c of caps) {
		const k = Math.round(c.y * 1e4);
		byY.set(k, [...(byY.get(k) ?? []), c]);
	}
	for (const list of byY.values()) {
		const welded = weld(list.map((c) => c.poly));
		list.forEach((c, i) => {
			const poly = welded[i]!;
			const mid: XZ = [
				poly.reduce((s, p) => s + p[0], 0) / poly.length,
				poly.reduce((s, p) => s + p[1], 0) / poly.length
			];
			g.flat([mid, ...poly, poly[0]!], c.y, true, c.style);
		});
	}
}

/** One upright face of an inside wall, waiting for its ink frame. */
interface WallFace {
	readonly p: XZ;
	readonly q: XZ;
	readonly y0: number;
	readonly y1: number;
	readonly facing: XZ;
	readonly style: FaceStyle;
	/** The heights its ink runs between. */
	readonly v0: number;
	readonly v1: number;
}

/**
 * Draws a floor's wall faces with one ink frame per surface (#408): faces in
 * one plane, turned the same way, in one colour and inked between the same
 * heights, that touch side by side are one surface, whichever wall each
 * came from. So a run of walls laid end to end, or a wall's end flush with
 * the face of the one it turns a corner on, reads as the one face it is.
 */
function drawWallFaces(g: Geo, faces: readonly WallFace[]) {
	const r = (x: number) => Math.round(x * 1e4);
	const groups = new Map<string, { f: WallFace; u0: number; u1: number }[]>();
	for (const f of faces) {
		// u: metres along the plane, the facing turned a right angle.
		const along: XZ = [-f.facing[1], f.facing[0]];
		const up = f.p[0] * along[0] + f.p[1] * along[1],
			uq = f.q[0] * along[0] + f.q[1] * along[1];
		const key = [
			r(f.facing[0]),
			r(f.facing[1]),
			r(f.p[0] * f.facing[0] + f.p[1] * f.facing[1]),
			r(f.v0),
			r(f.v1),
			f.style.color.join()
		].join('|');
		const list = groups.get(key) ?? [];
		list.push({ f, u0: Math.min(up, uq), u1: Math.max(up, uq) });
		groups.set(key, list);
	}
	for (const list of groups.values()) {
		list.sort((a, b) => a.u0 - b.u0);
		let i = 0;
		while (i < list.length) {
			let hi = list[i]!.u1;
			let j = i + 1;
			while (j < list.length && list[j]!.u0 <= hi + 1e-4) hi = Math.max(hi, list[j++]!.u1);
			const lo = list[i]!.u0;
			for (const { f } of list.slice(i, j)) {
				const along: XZ = [-f.facing[1], f.facing[0]];
				const u = (x: XZ) => x[0] * along[0] + x[1] * along[1];
				framedPanel(g, f.p, f.q, u(f.p), u(f.q), f.y0, f.y1, f.facing, f.style, {
					u0: lo,
					u1: hi,
					v0: f.v0,
					v1: f.v1
				});
			}
			i = j;
		}
	}
}

/**
 * A wall's run from a to b between its doorways, a lintel over each. Its
 * long faces go to `faces`, pieces of one surface for the ink however many
 * the doors cut them into, and its ends only where nothing abuts them: the
 * jambs up to the door head and the wall's own ends (#408). Every face stops
 * at the floor's ceiling. A lift shaft's faces into it are the car's (#571), in its own colour.
 */
function partition(g: Geo, faces: WallFace[], w: Partition, style: FaceStyle, span: WallSpan) {
	const l = len(sub(w.b, w.a));
	if (l < 1e-6) return;
	const t = w.thickness / 2;
	const dir: XZ = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
	const across: XZ = [-dir[1], dir[0]];
	const at = (m: number, s: number): XZ => [
		w.a[0] + dir[0] * m + across[0] * s,
		w.a[1] + dir[1] * m + across[1] * s
	];
	const into = (r: Rect | null | undefined, p: XZ, facing: XZ) => {
		if (!r) return false;
		const x = p[0] + facing[0] * 0.05,
			z = p[1] + facing[1] * 0.05;
		return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
	};
	/** A face from p to q, y0 to y1, inked between the floor and its ceiling. */
	const face = (p: XZ, q: XZ, y0: number, y1: number, facing: XZ, own = false) => {
		const mid: XZ = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
		if (span.inwardOnly && !into(span.inwardOnly, mid, facing)) return;
		const look = w.kind === 'lift' && span.car && into(span.shaft, mid, facing) ? span.car : style;
		const top = Math.min(y1, span.ceiling);
		if (top - y0 <= 1e-3) return;
		const [v0, v1] = own ? [y0, top] : [w.y0, Math.min(w.y1, span.ceiling)];
		faces.push({ p, q, y0, y1: top, facing, style: look, v0, v1 });
	};
	interface Piece {
		m0: number;
		m1: number;
		y0: number;
		y1: number;
		lintel: boolean;
	}
	const pieces: Piece[] = [];
	let m = 0;
	for (const gap of [...w.gaps].sort((a, b) => a.from - b.from)) {
		if (gap.from - m > 1e-3)
			pieces.push({ m0: m, m1: gap.from, y0: w.y0, y1: w.y1, lintel: false });
		if (w.y1 - gap.top > 1e-3)
			pieces.push({ m0: gap.from, m1: gap.to, y0: gap.top, y1: w.y1, lintel: true });
		m = gap.to;
	}
	if (l - m > 1e-3) pieces.push({ m0: m, m1: l, y0: w.y0, y1: w.y1, lintel: false });
	for (const p of pieces) {
		// The long faces, each a piece of the wall's whole face.
		for (const s of [1, -1] as const)
			face(at(p.m0, s * t), at(p.m1, s * t), p.y0, p.y1, [across[0] * s, across[1] * s]);
		// The ends, where no other piece stands against them: inked round, but for a
		// wall's end flush with the face it turns a corner on (drawWallFaces).
		for (const [end, sign] of [
			[p.m0, -1],
			[p.m1, 1]
		] as const) {
			const against = pieces.filter(
				(o) => o !== p && Math.abs((sign < 0 ? o.m1 : o.m0) - end) < 1e-6
			);
			let y = p.y0;
			for (const o of [...against].sort((a, b) => a.y0 - b.y0)) {
				if (o.y0 - y > 1e-3)
					face(
						at(end, -t),
						at(end, t),
						y,
						Math.min(o.y0, p.y1),
						[dir[0] * sign, dir[1] * sign],
						true
					);
				y = Math.max(y, o.y1);
			}
			if (p.y1 - y > 1e-3)
				face(
					at(end, -t),
					at(end, t),
					y,
					p.y1,
					[dir[0] * sign, dir[1] * sign],
					y > p.y0 + 1e-3 || against.length > 0
				);
		}
		// Its top, where the roof is far over it (#714).
		span.caps?.push({
			poly: [at(p.m0, -t), at(p.m1, -t), at(p.m1, t), at(p.m0, t)],
			y: Math.min(p.y1, span.ceiling),
			style
		});
		// A lintel's underside: the door head, inked round.
		if (p.lintel) {
			const a = at(p.m0, -t),
				b = at(p.m1, -t),
				c2 = at(p.m1, t),
				d = at(p.m0, t);
			// quad(a, b, c, d) faces cross(d - a, b - a): pick the order that faces down.
			const ny = (d[1] - a[1]) * (b[0] - a[0]) - (d[0] - a[0]) * (b[1] - a[1]);
			const y = p.y0;
			if (ny < 0)
				g.quad([a[0], y, a[1]], [b[0], y, b[1]], [c2[0], y, c2[1]], [d[0], y, d[1]], style);
			else g.quad([a[0], y, a[1]], [d[0], y, d[1]], [c2[0], y, c2[1]], [b[0], y, b[1]], style);
		}
	}
}

/**
 * A flight: its risers and treads, the soffit under it, and out in a room
 * (#409, #533) its sides: under each tread, or in a lobby seen from the street
 * (`lite`, #410) one stringer a side, a riser's depth over the nosings.
 */
function flight(g: Geo, f: Flight, lite = false) {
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
	// Out in a room (#409), its sides show: under each tread, down to the soffit. Unlined: the
	// steps' own edges are the line.
	if (!f.open) return;
	const string = face(C.riser, P.plain, { ink: false });
	const under = (m: number) => f.y0 - SLAB + ((f.y1 - f.y0) * m) / run;
	if (lite) {
		for (const s of [-1, 1] as const) {
			const p = point(0, s),
				q = point(run, s);
			faced(
				g,
				[
					[p[0], under(0), p[1]],
					[q[0], under(run), q[1]],
					[q[0], f.y1, q[1]],
					[p[0], f.y0 + rise, p[1]]
				],
				[side[0] * s, 0, side[1] * s],
				string
			);
		}
		return;
	}
	for (const s of [-1, 1] as const)
		for (let i = 0; i < treads; i++) {
			const m0 = i * tread,
				m1 = (i + 1) * tread;
			const y = f.y0 + (i + 1) * rise;
			const p = point(m0, s),
				q = point(m1, s);
			faced(
				g,
				[
					[p[0], under(m0), p[1]],
					[q[0], under(m1), q[1]],
					[q[0], y, q[1]],
					[p[0], y, p[1]]
				],
				[side[0] * s, 0, side[1] * s],
				string
			);
		}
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
	// A split down the middle: double doors. The two leaves and the split lie
	// side by side in the one plane (#1531): the split once stood a centimetre
	// proud of a whole leaf, under a depth step past 90 m on foot, and fought it.
	// The leaves are pieces of one surface for the ink (#408), so it rings the
	// pair and not the split.
	const w = len(sub(b, a));
	const at = (m: number): XZ => [a[0] + ((b[0] - a[0]) * m) / w, a[1] + ((b[1] - a[1]) * m) / w];
	const half = w * 0.012;
	const frame = { u0: 0, u1: w, v0: d.y0, v1: d.y1 };
	framedPanel(g, a, at(w / 2 - half), 0, w / 2 - half, d.y0, d.y1, d.out, leaf, frame);
	framedPanel(g, at(w / 2 + half), b, w / 2 + half, w, d.y0, d.y1, d.out, leaf, frame);
	panel(
		g,
		at(w / 2 - half),
		at(w / 2 + half),
		d.y0,
		d.y1,
		d.out,
		face(C.frame, P.plain, { ink: false })
	);
}

export function buildInterior(
	inside: Interior,
	building: Building,
	options: InteriorOptions = {}
): InteriorGeometry {
	const steps = buildInteriorSteps(inside, building, options);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/**
 * `buildInterior` a slice at a time (#410): a floor's slabs, each outer wall and
 * its partitions (#675, #2704), then each flight and the rest of the stairs, so
 * a tower's inside can be laid out over several frames. Draining it gives the
 * same arrays as `buildInterior`.
 */
export function* buildInteriorSteps(
	inside: Interior,
	building: Building,
	{ palette = PALETTE, floors, leaves = true, lite = false, lights: warm }: InteriorOptions = {}
): Generator<void, InteriorGeometry, void> {
	const solid = new Geo();
	const glass = new Geo();
	const lights: LightRun[] = [];
	const colours = palette.map(rgb);
	const wanted = floors ? new Set(floors) : null;
	// A house's rooms (#2892) are bare walls in its own faded paint, storey by storey.
	const paint =
		building.prefab && isHomeId(building.prefab.id)
			? HOME_PAINT
			: inside.abandoned
				? fadedPaint(inside.seed)
				: null;
	const car = face(C.car, P.plain);
	const ceiling = face(C.ceiling, P.plain);
	const light = face(C.light, P.light, { ink: false });
	const column = face(C.column, P.plain);
	const rim = face(C.soffit, P.plain);
	for (let k = 0; k < inside.floors.length; k++) {
		const f = inside.floors[k]!;
		if (wanted && !wanted.has(k)) continue;
		// The lift's shaft in the building's own colour, a little deeper, as the old core was.
		const core = face(scaleRGB(colours[building.parts[f.part]!.color] ?? C.wall, 0.92), P.plain);
		const wall = face(paint?.[k % paint.length]!.wall ?? C.wall, P.plain);
		const part = face(paint?.[k % paint.length]!.part ?? C.partition, P.plain);
		const spine = face(paint?.[k % paint.length]!.part ?? C.spine, P.plain);
		const floorFace = face(FLOORS[f.plan] ?? C.spine, P.roof);
		const surface = inset(f.outline, 0.02);
		// Less the stair hole and any open well's (#409).
		const above = inside.wells.filter((w) => w.upper === k).map((w) => w.hole);
		const below = inside.wells.filter((w) => w.lower === k).map((w) => w.hole);
		for (const piece of slabPieces(surface, [f.floorHole, ...above]))
			solid.flat(piece, f.y, true, floorFace);
		// Under a slanted roof (#714) the ceiling is the roof's underside.
		const roofAt = (x: number, z: number) => ceilingAt(f, x, z);
		for (const piece of slabPieces(surface, [f.ceilingHole, ...below]))
			if (f.vault) solid.sloped(piece, roofAt, false, ceiling);
			else solid.flat(piece, f.ceiling, false, ceiling);
		for (const h of above) holeRim(solid, h, f.y, rim);
		// The stair's hole (#533): open, so its slab's edge shows all round.
		if (f.floorHole) holeRim(solid, f.floorHole, f.y, rim);
		const start = solid.vertexCount;
		for (const r of f.lights) lightPanel(solid, r, f, light);
		if (f.lights.length) lights.push({ floor: k, start, count: f.lights.length });
		// A floor in slices (#675): its slabs, each of its outer walls with its
		// panes (#2704), then its partitions. A tower's big floor as one slice took
		// tens of milliseconds on a phone, a hitch on its own.
		yield;
		const pane = paneStyle(building, f.part, f.level);
		const lit = warm
			? (u: number, y: number) => litPane(warm, building, inside.id, f.part, u, y)
			: null;
		// A walk-in pre-built building's (#1381) outer walls and glass are its model's: none of ours.
		if (!building.prefab?.open)
			for (const w of f.perimeter) {
				perimeter(solid, glass, w, wall, f.ceiling, lite, pane, f.level > 0, lit);
				yield;
			}
		const faces: WallFace[] = [];
		const caps: Cap[] = [];
		for (const w of f.walls)
			partition(solid, faces, w, w.kind === 'lift' ? core : w.kind === 'spine' ? spine : part, {
				ceiling: f.ceiling,
				shaft: inside.stair.shaft,
				car,
				// Under a vault (#714) the walls stop a storey up, the roof far over them: capped.
				...(f.vault && w.kind !== 'lift' ? { caps } : {})
			});
		drawWallFaces(solid, faces);
		// The lift's shaft under a vault (#714): a lid over it, its underside the car's ceiling.
		if (f.vault && inside.stair.shaft && f.walls.some((w) => w.kind === 'lift')) {
			const s = inside.stair.shaft;
			const t = CORE_WALL;
			const outer: XZ[] = [
				[s.x0 - t / 2, s.z0 - t / 2],
				[s.x1 + t / 2, s.z0 - t / 2],
				[s.x1 + t / 2, s.z1 + t / 2],
				[s.x0 - t / 2, s.z1 + t / 2]
			];
			caps.push({ poly: outer, y: f.ceiling, style: core });
			const inner: XZ[] = [
				[s.x0 + t, s.z0 + t],
				[s.x1 - t, s.z0 + t],
				[s.x1 - t, s.z1 - t],
				[s.x0 + t, s.z1 - t]
			];
			solid.flat(inner, f.ceiling - HEAD_DROP, false, ceiling);
		}
		drawCaps(solid, caps);
		// In a double-height lobby (#633) the stopped car keeps a car's ceiling, not the lobby's.
		const shaft = inside.stair.shaft;
		if (shaft && f.walls.some((w) => w.kind === 'lift') && f.ceiling - f.y > CAR_HEIGHT + 0.01) {
			const t = CORE_WALL;
			const inner: XZ[] = [
				[shaft.x0 + t, shaft.z0 + t],
				[shaft.x1 - t, shaft.z0 + t],
				[shaft.x1 - t, shaft.z1 - t],
				[shaft.x0 + t, shaft.z1 - t]
			];
			solid.flat(inner, f.y + CAR_HEIGHT, false, ceiling);
		}
		for (const [x, z] of f.columns)
			if (f.vault) vaultColumn(solid, x, z, f, column);
			else
				solid.box(x - 0.3, x + 0.3, f.y, f.ceiling, z - 0.3, z + 0.3, column, column, {
					top: false
				});
		yield;
	}
	// Each part of the stair is drawn with the floor it stands on (#533): a
	// flight with the floor at its foot, a rail with the floor or flight under
	// it, the roof's with the top floor; a turn's landing with the floor below.
	const floorOf = (y: number) => {
		let k = 0;
		inside.floors.forEach((f, i) => {
			if (y >= f.y - 0.01) k = i;
		});
		return k;
	};
	const levelIn = (y: number) => !wanted || wanted.has(floorOf(y));
	for (const fl of inside.stair.flights)
		if (levelIn(fl.y0)) {
			flight(solid, fl, lite);
			yield;
		}
	for (const l of inside.stair.landings) if (levelIn(l.y)) landing(solid, l);
	for (const r of inside.stair.rails) if (levelIn(r.y0)) rail(solid, r);
	for (const w of inside.wells) if (!wanted || wanted.has(w.lower)) openWell(solid, w);
	const roof = inside.roof;
	if (roof && levelIn(roof.y)) {
		const k = inside.floors.length - 1;
		const top = inside.floors[k]!;
		const core = face(scaleRGB(colours[building.parts[top.part]!.color] ?? C.wall, 0.92), P.plain);
		headhouse(
			solid,
			roof,
			top.ceilingHole ?? inside.stair.hole,
			core,
			face(C.ceiling, P.plain),
			face(FLOORS.open!, P.roof),
			rim,
			{
				ceiling: roof.ceiling,
				shaft: inside.stair.shaft,
				car,
				inwardOnly: roof.house
			}
		);
	}
	if (leaves && (!wanted || wanted.has(0)))
		// A party-wall doorway (#1065) is open: no leaves.
		for (const d of inside.doors) if (!d.onto && hasLeaves(d)) streetDoor(solid, d);
	return { solid, glass, lights };
}

/**
 * The headhouse from inside (#409): its walls' faces into it (the city draws
 * the outside), its ceiling, and its floor round the stair's hole (#533): the
 * city leaves the roof open under the headhouse.
 */
function headhouse(
	g: Geo,
	roof: RoofExit,
	hole: Rect,
	wall: FaceStyle,
	ceiling: FaceStyle,
	floor: FaceStyle,
	rim: FaceStyle,
	span: WallSpan
) {
	const faces: WallFace[] = [];
	for (const w of roof.walls) partition(g, faces, w, wall, span);
	drawWallFaces(g, faces);
	const t = CORE_WALL;
	const h = roof.house;
	const inner: XZ[] = [
		[h.x0 + t, h.z0 + t],
		[h.x1 - t, h.z0 + t],
		[h.x1 - t, h.z1 - t],
		[h.x0 + t, h.z1 - t]
	];
	for (const piece of weld(minusRects(inner, [hole]))) g.flat(piece, roof.y, true, floor);
	holeRim(g, hole, roof.y, rim);
	g.flat(
		[
			[h.x0 + t, h.z0 + t],
			[h.x1 - t, h.z0 + t],
			[h.x1 - t, h.z1 - t],
			[h.x0 + t, h.z1 - t]
		],
		roof.ceiling,
		false,
		ceiling
	);
}

/** A hole's edge in a slab, all round, facing in: the slab's thickness under the floor at y. */
function holeRim(g: Geo, h: Rect, y: number, style: FaceStyle) {
	const y0 = y - SLAB;
	panel(g, [h.x0, h.z0], [h.x1, h.z0], y0, y, [0, 1], style);
	panel(g, [h.x1, h.z0], [h.x1, h.z1], y0, y, [-1, 0], style);
	panel(g, [h.x1, h.z1], [h.x0, h.z1], y0, y, [0, -1], style);
	panel(g, [h.x0, h.z1], [h.x0, h.z0], y0, y, [1, 0], style);
}

/** A quad turned to face `n`, whatever order its corners come in. */
function faced(g: Geo, p: readonly V3[], n: V3, style: FaceStyle) {
	const [a, b, , d] = p as [V3, V3, V3, V3];
	const u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
	const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const c = [
		u[1]! * v[2]! - u[2]! * v[1]!,
		u[2]! * v[0]! - u[0]! * v[2]!,
		u[0]! * v[1]! - u[1]! * v[0]!
	];
	if (c[0]! * n[0] + c[1]! * n[1] + c[2]! * n[2] >= 0) g.quad(p[0]!, p[1]!, p[2]!, p[3]!, style);
	else g.quad(p[0]!, p[3]!, p[2]!, p[1]!, style);
}

type V3 = [number, number, number];

/**
 * A guard rail (#409): a barred panel seen from both sides, from its foot to
 * its height (sloping where it runs beside a flight), and a handrail on top.
 * Neither is inked: a rail is a fine thing, and its line is its own.
 */
function rail(g: Geo, r: Rail) {
	const d = sub(r.b, r.a);
	const l = len(d);
	if (l < 1e-6) return;
	const across: XZ = [(-d[1] / l) * 0.03, (d[0] / l) * 0.03];
	const bars = face(C.bars, P.grille, { ink: false });
	const top = r.height;
	const panelPts: V3[] = [
		[r.a[0], r.y0, r.a[1]],
		[r.b[0], r.y1, r.b[1]],
		[r.b[0], r.y1 + top - 0.05, r.b[1]],
		[r.a[0], r.y0 + top - 0.05, r.a[1]]
	];
	faced(g, panelPts, [across[0], 0, across[1]], bars);
	faced(g, panelPts, [-across[0], 0, -across[1]], bars);
	// The handrail: its top and its two sides.
	const hand = face(C.handrail, P.plain, { ink: false });
	const at = (p: XZ, y: number, s: number): V3 => [p[0] + across[0] * s, y, p[1] + across[1] * s];
	const ya0 = r.y0 + top - 0.06,
		ya1 = r.y0 + top,
		yb0 = r.y1 + top - 0.06,
		yb1 = r.y1 + top;
	faced(g, [at(r.a, ya1, -1), at(r.b, yb1, -1), at(r.b, yb1, 1), at(r.a, ya1, 1)], [0, 1, 0], hand);
	for (const s of [-1, 1])
		faced(
			g,
			[at(r.a, ya0, s), at(r.b, yb0, s), at(r.b, yb1, s), at(r.a, ya1, s)],
			[across[0] * s, 0, across[1] * s],
			hand
		);
}

/** An open well (#409): its flights with their sides, the half landing, and the rails. */
function openWell(g: Geo, w: OpenWell) {
	for (const f of w.flights) flight(g, f);
	landing(g, w.landing);
	for (const r of w.rails) rail(g, r);
}

/** A ceiling light's panel, a hair under the ceiling: up a vault's slope under a slanted roof (#714). */
function lightPanel(g: Geo, r: Rect, f: Pick<Floor, 'ceiling' | 'vault'>, style: FaceStyle) {
	const corners: XZ[] = [
		[r.x0, r.z0],
		[r.x1, r.z0],
		[r.x1, r.z1],
		[r.x0, r.z1]
	];
	if (f.vault) g.sloped(corners, (x, z) => ceilingAt(f, x, z) - 0.02, false, style);
	else g.flat(corners, f.ceiling - 0.02, false, style);
}

/** A column up to a vault (#714): its four sides, each cut along the roof's underside over it. */
function vaultColumn(g: Geo, x: number, z: number, f: Floor, style: FaceStyle) {
	const h = 0.3;
	const top = (px: number, pz: number) => ceilingAt(f, px, pz) - HEAD_DROP;
	const ring: XZ[] = [
		[x - h, z - h],
		[x + h, z - h],
		[x + h, z + h],
		[x - h, z + h]
	];
	for (let i = 0; i < 4; i++) {
		const [ax, az] = ring[i]!;
		const [bx, bz] = ring[(i + 1) % 4]!;
		const ta = top(ax, az),
			tb = top(bx, bz);
		// Wound as box()'s sides: -z, +x, +z, -x, each facing out.
		g.quad([ax, f.y, az], [bx, f.y, bz], [bx, tb, bz], [ax, ta, az], style, [
			[0, 0],
			[2 * h, 0],
			[2 * h, tb - f.y],
			[0, ta - f.y]
		]);
	}
}

/**
 * Pieces of one floor that meet corner to corner (#408). A floor cut round
 * the stair hole (core/city/interior minusRect) leaves the side pieces'
 * corners part way along the long pieces' edges: T-junctions, which
 * rasterise with pinholes along the line. Each such corner is added to the
 * edge it lies on, and each piece starts from a corner on no split edge, so
 * `Geo.flat`'s fan from its first corner never runs a triangle edge past one.
 */
export function weld(pieces: readonly (readonly XZ[])[]): XZ[][] {
	const corners = pieces.flat();
	return pieces.map((poly) => {
		const out: XZ[] = [];
		/** For each original corner, its index in `out`, and whether a split edge touches it. */
		const index: number[] = [];
		const split = poly.map(() => false);
		for (let i = 0; i < poly.length; i++) {
			const a = poly[i]!,
				b = poly[(i + 1) % poly.length]!;
			index.push(out.length);
			out.push(a);
			const d = sub(b, a);
			const l2 = d[0] * d[0] + d[1] * d[1];
			if (l2 < 1e-12) continue;
			const on = corners
				.map((p) => ({
					p,
					s: ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2,
					off: Math.abs((p[0] - a[0]) * d[1] - (p[1] - a[1]) * d[0]) / Math.sqrt(l2)
				}))
				.filter((h) => h.off < 1e-6 && h.s > 1e-6 && h.s < 1 - 1e-6)
				.sort((h, k) => h.s - k.s)
				.filter((h, j, all) => j === 0 || h.s - all[j - 1]!.s > 1e-9);
			if (!on.length) continue;
			split[i] = true;
			split[(i + 1) % poly.length] = true;
			for (const h of on) out.push(h.p);
		}
		const start = split.findIndex((s) => !s);
		return start <= 0 ? out : [...out.slice(index[start]!), ...out.slice(0, index[start]!)];
	});
}

/**
 * A floor or ceiling round its holes, T-junction free: round the stair hole
 * alone the four pieces minusRect cuts, welded; with an open well's hole too
 * (#409), the cells of the grid all the holes' lines cut it into.
 */
function slabPieces(surface: readonly XZ[], holes: readonly (Rect | null)[]): XZ[][] {
	const real = holes.filter((h): h is Rect => h !== null);
	return real.length > 1 ? cellsAround(surface, real) : weld(minusRects(surface, real));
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

/**
 * A lift's car on its own (#634), for the moments it rides between floors:
 * its floor, its ceiling and its four walls' inner faces in the shaft's own
 * steel, the doorway in the door wall with its reveals, out to where the
 * leaves stand. Built at the car's floor, y 0, to be moved up and down the
 * shaft; `height` is its ceiling over the floor, `plan` the floor's plan for
 * its colour, as the slab under the car is drawn on the floor it left.
 */
export function liftCarGeometry(lift: Lift, height: number, plan: string): Geo {
	const g = new Geo();
	const steel = face(C.car, P.plain);
	const { car } = lift;
	const { door } = lift.stops[0]!;
	const mid: XZ = [(car[0][0] + car[2][0]) / 2, (car[0][1] + car[2][1]) / 2];
	g.flat(car, 0, true, face(FLOORS[plan] ?? C.spine, P.roof));
	g.flat(car, height, false, face(C.ceiling, P.plain));
	/** A face from p to q, y0 to y1, turned to face the car's middle. */
	const inward = (p: XZ, q: XZ, y0: number, y1: number, style: FaceStyle = steel) => {
		const u = sub(q, p);
		const m: XZ = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
		const toMid = sub(mid, m);
		// The quad's normal is (u.z, -u.x): turned round if that is away from the middle.
		const [a, b] = u[1] * toMid[0] - u[0] * toMid[1] >= 0 ? [p, q] : [q, p];
		g.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], style);
	};
	const dm: XZ = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2];
	const head = door.y1 - door.y0;
	for (let i = 0; i < 4; i++) {
		const p = car[i]!,
			q = car[(i + 1) % 4]!;
		const u = sub(q, p);
		const l = len(u);
		// The door wall: the one whose line the doorway's middle stands off by the wall's thickness.
		const off = Math.abs((dm[0] - p[0]) * u[1] - (dm[1] - p[1]) * u[0]) / l;
		if (Math.abs(off - CORE_WALL) > 0.05) {
			inward(p, q, 0, height);
			continue;
		}
		// Along the wall, the doorway's edges (the door's a and b, projected), in order from p.
		const along = (x: XZ) => ((x[0] - p[0]) * u[0] + (x[1] - p[1]) * u[1]) / l;
		const at = (s: number): XZ => [p[0] + (u[0] * s) / l, p[1] + (u[1] * s) / l];
		const [s0, s1] = [along(door.a), along(door.b)].sort((x, y) => x - y) as [number, number];
		inward(p, at(s0), 0, height);
		inward(at(s1), q, 0, height);
		inward(at(s0), at(s1), head, height);
		// The reveals, through the wall to the leaves: the jambs and the head's soffit.
		const out: XZ = [door.out[0] * CORE_WALL, door.out[1] * CORE_WALL];
		const through = (x: XZ): XZ => [x[0] + out[0], x[1] + out[1]];
		const jamb = (s: number, toward: number) => {
			const e = at(s),
				f = through(e);
			// Facing into the doorway: toward its middle along the wall.
			const n: XZ = [(u[0] / l) * toward, (u[1] / l) * toward];
			const [a, b] = out[1] * n[0] - out[0] * n[1] >= 0 ? [e, f] : [f, e];
			g.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], head, b[1]], [a[0], head, a[1]], steel);
		};
		jamb(s0, 1);
		jamb(s1, -1);
		const e0 = at(s0),
			e1 = at(s1);
		g.flat([e0, e1, through(e1), through(e0)], head, false, steel);
	}
	return g;
}
