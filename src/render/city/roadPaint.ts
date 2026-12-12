// The road's own surfaces (#1046), drawn: core/city/roadMarks says where each
// mark and kerb drop goes; here each is one quad on the lane paint (the kerb
// drops on the ground, in their tile), its look the cel shader's pattern
// (P.zebra, kerbStrip, grate, manhole, word), so no mark is more than two
// triangles and no two share a patch of road (#486).
import { roadSurfaceOf, type GroundSlab } from '../../core/city/ground';
import type { CityLayout, Street } from '../../core/city/layout';
import { ROAD, type RoadMark, type RoadMarkKind } from '../../core/city/roadMarks';
import { Geo, P, rgb, type FaceStyle, type RGB, type V3 } from './geometry';

const PAINT = rgb('#f4f4ee');
/** The kerb strip's green walk: a guess at the kit's green (JS_MarkGreen), softened to the city's pastels. */
export const WALK_GREEN = rgb('#6aae7c');
const IRON = rgb('#5c5f63');

const styleOf = (color: RGB, pattern: number): FaceStyle => ({
	color,
	pattern: pattern as FaceStyle['pattern'],
	ink: false
});

const STYLES: Record<RoadMarkKind, FaceStyle> = {
	zebra: styleOf(PAINT, P.zebra),
	stop: styleOf(PAINT, P.plain),
	word: styleOf(PAINT, P.word),
	strip: styleOf(WALK_GREEN, P.kerbStrip),
	grate: styleOf(IRON, P.grate),
	manhole: styleOf(IRON, P.manhole)
};

/**
 * A rectangle on the road, `a0..a1` along and `o0..o1` across a frame whose
 * points `pt` places, wound to face up, its (u, v) from `uvAt` at each corner.
 */
export function roadQuad(
	g: Geo,
	pt: (a: number, o: number) => V3,
	a0: number,
	a1: number,
	o0: number,
	o1: number,
	style: FaceStyle,
	uvAt: (a: number, o: number) => [number, number]
) {
	const c: [number, number][] = [
		[a0, o0],
		[a1, o0],
		[a1, o1],
		[a0, o1]
	];
	const p = c.map(([a, o]) => pt(a, o));
	const [A, B, , D] = p as [V3, V3, V3, V3];
	// The quad's normal is cross(d - a, b - a); its y is this, in the frame's own turn.
	const up = (D[2] - A[2]) * (B[0] - A[0]) - (D[0] - A[0]) * (B[2] - A[2]) > 0;
	const order = up ? [0, 1, 2, 3] : [1, 0, 3, 2];
	const uv = c.map(([a, o]) => uvAt(a, o));
	const w = Math.abs(uvAt(a1, o0)[0] - uvAt(a0, o0)[0]) || Math.abs(a1 - a0);
	const h = Math.abs(uvAt(a0, o1)[1] - uvAt(a0, o0)[1]) || Math.abs(o1 - o0);
	g.quad(
		p[order[0]!]!,
		p[order[1]!]!,
		p[order[2]!]!,
		p[order[3]!]!,
		style,
		order.map((i) => uv[i]!),
		[w, h]
	);
}

/**
 * A zebra crossing as one quad (P.zebra): `a0..a1` along the street, its bars
 * across it from `o0` to `o1`, set so a bar ends flush at either end.
 */
export function zebraQuad(
	g: Geo,
	pt: (a: number, o: number) => V3,
	a0: number,
	a1: number,
	o0: number,
	o1: number
) {
	const [lo, hi] = o0 < o1 ? [o0, o1] : [o1, o0];
	// Centred: a whole number of periods plus one bar fills it, the slack split.
	const pad = ((hi - lo + 0.5) % 1) / 2;
	roadQuad(g, pt, a0, a1, lo, hi, STYLES.zebra, (a, o) => [o - lo - pad, Math.abs(a - a0)]);
}

/** A point on a grid street, `a` along it and `o` across from its centre line, `y` up. */
export const streetPoint =
	(s: Street, y: number) =>
	(a: number, o: number): V3 =>
		s.axis === 'x' ? [a, y, s.at + o] : [s.at + o, y, a];

/** One mark, as its kind draws it. */
export function drawMark(g: Geo, m: RoadMark, y: number) {
	const pt = streetPoint(m.street, y);
	const { a0, a1, o0, o1 } = m;
	switch (m.kind) {
		case 'zebra':
			zebraQuad(g, pt, a0, a1, o0, o1);
			return;
		case 'word': {
			// u to the reader's right, v toward the stop line (a0 is the stop line's end).
			// Driving +dir along x, the right is -z; along z, +x (left-hand traffic, build.ts lanes).
			const right = m.street.axis === 'x' ? -m.dir : m.dir;
			const left = right > 0 ? Math.min(o0, o1) : Math.max(o0, o1);
			roadQuad(g, pt, a0, a1, o0, o1, STYLES.word, (a, o) => [
				(o - left) * right,
				ROAD.word.length * 3 + ROAD.word.gap * 2 - Math.abs(a - a0)
			]);
			return;
		}
		case 'strip': {
			// u along the street in world metres (its grates line up down the street), v out from the kerb.
			const kerb = m.o0;
			roadQuad(g, pt, a0, a1, o0, o1, STYLES.strip, (a, o) => [a, Math.abs(o - kerb)]);
			return;
		}
		default: {
			const lo = Math.min(a0, a1),
				ol = Math.min(o0, o1);
			roadQuad(g, pt, a0, a1, o0, o1, STYLES[m.kind], (a, o) => [a - lo, o - ol]);
		}
	}
}

/** Every mark of the road's surfaces (none with `?roads=old`), on the lane paint at `y`. */
export function drawRoadMarks(layout: CityLayout, g: Geo, y: number) {
	for (const m of roadSurfaceOf(layout).marks) drawMark(g, m, y);
}

/**
 * A kerb drop (#1046): its sloped top, from the kerb's top down to the road.
 * Its sides are a few centimetres tall, against the kerb: not drawn.
 */
export function drawRamp(g: Geo, r: GroundSlab, top: FaceStyle) {
	const s = r.slope!;
	// The high edge: the slab's full top, at the end its slope does not fall to.
	const yAt = (x: number, z: number) => {
		const v = s.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
		const t = s.sign > 0 ? v : 1 - v;
		return r.y1 - s.drop * t;
	};
	const p = (x: number, z: number): V3 => [x, yAt(x, z), z];
	const w = r.x1 - r.x0,
		h = r.z1 - r.z0;
	// Wound to face up, as a box's top (Geo.box).
	g.quad(
		p(r.x0, r.z0),
		p(r.x1, r.z0),
		p(r.x1, r.z1),
		p(r.x0, r.z1),
		top,
		[
			[0, 0],
			[w, 0],
			[w, h],
			[0, h]
		],
		[w, h]
	);
}
