// The UN Spacy emblem (#2346), David's UN_Spacy_Logo.svg: a red roundel inside
// a black outline, a white kite with curved sides and a black spine. The SVG is
// baked to outlines by tools/emblem/bake.ts (unSpacyEmblem.data.ts); this turns
// them into flat triangles, in unit space (outer outline radius 1, +v toward
// the kite's tip, which points out of the depot's front), for the leaf's paint
// and the depot marks alike. Layers lie one above the other, each wound
// clockwise in (u, v) to face up like the roundel it replaces.
import { EMBLEM_DATA as D } from './unSpacyEmblem.data';

export type UV = readonly [number, number];
export interface EmblemTri {
	/** 0 outline, 1 red, 2 kite outline, 3 kite, 4 spine: each paints over the last. */
	readonly layer: 0 | 1 | 2 | 3 | 4;
	readonly colour: 'black' | 'red' | 'white';
	readonly a: UV;
	readonly b: UV;
	readonly c: UV;
}

/** Segments in each of the roundel's discs. */
const DISC = 40;
/** The lite emblem's disc segments, and the kite's points kept (the curves were flattened in eights). */
const LITE_DISC = 14;
const LITE_STEP = 4;
/** A corner's miter is held to this many half-widths: the kite's tip is sharp. */
const MITER = 2;

const area2 = (p: readonly UV[]) => {
	let s = 0;
	for (let i = 0; i < p.length; i++) {
		const a = p[i]!,
			b = p[(i + 1) % p.length]!;
		s += a[0] * b[1] - b[0] * a[1];
	}
	return s;
};
const cross = (a: UV, b: UV, c: UV) =>
	(b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** A simple polygon as triangles, each clockwise in (u, v), by ear clipping. */
function triangulate(poly: readonly UV[]): [UV, UV, UV][] {
	const ids = poly.map((_, i) => i);
	if (area2(poly) > 0) ids.reverse(); // clockwise
	const out: [UV, UV, UV][] = [];
	const inside = (p: UV, a: UV, b: UV, c: UV) =>
		cross(a, b, p) <= 0 && cross(b, c, p) <= 0 && cross(c, a, p) <= 0;
	let guard = ids.length * ids.length;
	while (ids.length > 3 && guard-- > 0) {
		let clipped = false;
		for (let k = 0; k < ids.length; k++) {
			const ia = ids[(k + ids.length - 1) % ids.length]!,
				ib = ids[k]!,
				ic = ids[(k + 1) % ids.length]!;
			const a = poly[ia]!,
				b = poly[ib]!,
				c = poly[ic]!;
			if (cross(a, b, c) >= 0) continue; // a reflex corner
			if (ids.some((j) => j !== ia && j !== ib && j !== ic && inside(poly[j]!, a, b, c))) continue;
			out.push([a, b, c]);
			ids.splice(k, 1);
			clipped = true;
			break;
		}
		if (!clipped) break;
	}
	if (ids.length === 3) out.push([poly[ids[0]!]!, poly[ids[1]!]!, poly[ids[2]!]!]);
	return out;
}

/** `poly` pushed out by `w` along its corners' bisectors, the miter capped. */
function grow(poly: readonly UV[], w: number): UV[] {
	const sign = area2(poly) > 0 ? 1 : -1; // outward is to the right of a CCW walk
	return poly.map((p, i) => {
		const a = poly[(i + poly.length - 1) % poly.length]!,
			b = poly[(i + 1) % poly.length]!;
		const n = (s: UV, e: UV): UV => {
			const dx = e[0] - s[0],
				dy = e[1] - s[1],
				l = Math.hypot(dx, dy) || 1;
			return [(sign * dy) / l, (-sign * dx) / l];
		};
		const n0 = n(a, p),
			n1 = n(p, b);
		let mx = n0[0] + n1[0],
			my = n0[1] + n1[1];
		const ml = Math.hypot(mx, my) || 1;
		mx /= ml;
		my /= ml;
		const k = Math.min(1 / Math.max(mx * n0[0] + my * n0[1], 1e-6), MITER);
		return [p[0] + mx * w * k, p[1] + my * w * k] as UV;
	});
}

const disc = (r: number, n: number): UV[] =>
	Array.from({ length: n }, (_, i) => {
		const a = ((i + 0.5) / n) * Math.PI * 2;
		return [Math.cos(a) * r, Math.sin(a) * r] as UV;
	});

function build(lite: boolean): EmblemTri[] {
	const out: EmblemTri[] = [];
	const add = (
		layer: EmblemTri['layer'],
		colour: EmblemTri['colour'],
		tris: readonly (readonly [UV, UV, UV])[]
	) => {
		for (const [a, b, c] of tris) out.push({ layer, colour, a, b, c });
	};
	// Lite: every LITE_STEP-th point of the kite's curves and a coarser disc, for the depots' marks, which a tight triangle cap bounds.
	const kite = (D.kite as unknown as UV[]).filter((_, i) => !lite || i % LITE_STEP === 0);
	const n = lite ? LITE_DISC : DISC;
	add(0, 'black', triangulate(disc(1, n)));
	add(1, 'red', triangulate(disc(D.ringInner, n)));
	add(2, 'black', triangulate(grow(kite, D.kiteStroke / 2)));
	add(3, 'white', triangulate(kite));
	// The spine: a bar down the kite's middle, its width the stroke's.
	const [p0, p1] = D.axis as unknown as [UV, UV];
	const w = D.axisStroke / 2;
	const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
	const nx = ((p1[1] - p0[1]) / l) * w,
		ny = (-(p1[0] - p0[0]) / l) * w;
	add(
		4,
		'black',
		triangulate([
			[p0[0] + nx, p0[1] + ny],
			[p1[0] + nx, p1[1] + ny],
			[p1[0] - nx, p1[1] - ny],
			[p0[0] - nx, p0[1] - ny]
		])
	);
	return out;
}

const cached: Partial<Record<'full' | 'lite', EmblemTri[]>> = {};
/** The whole emblem, bottom layer first; `lite` is the cheaper cut for the depots' marks. */
export function emblemTriangles(detail: 'full' | 'lite' = 'full'): readonly EmblemTri[] {
	return (cached[detail] ??= build(detail === 'lite'));
}

/** `poly` kept where `side * u >= 0` (Sutherland-Hodgman). */
function clipHalf(poly: readonly UV[], side: 1 | -1): UV[] {
	const out: UV[] = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		const da = side * a[0],
			db = side * b[0];
		if (da >= 0) out.push(a);
		if (da >= 0 !== db >= 0) {
			const t = da / (da - db);
			out.push([0, a[1] + (b[1] - a[1]) * t]);
		}
	}
	return out;
}

let halves: Record<'-1' | '1', EmblemTri[]> | undefined;
/**
 * One half of the emblem, for a door leaf: `side` -1 the half toward -u, 1 the
 * half toward +u, cut on the spine and still clockwise in (u, v).
 */
export function emblemHalf(side: 1 | -1): readonly EmblemTri[] {
	halves ??= { '-1': cut(-1), '1': cut(1) };
	return halves[String(side) as '-1' | '1'];
}
function cut(side: 1 | -1): EmblemTri[] {
	const out: EmblemTri[] = [];
	for (const t of emblemTriangles()) {
		const poly = clipHalf([t.a, t.b, t.c], side);
		for (let i = 1; i + 1 < poly.length; i++)
			if (Math.abs(cross(poly[0]!, poly[i]!, poly[i + 1]!)) > 1e-9)
				out.push({ ...t, a: poly[0]!, b: poly[i]!, c: poly[i + 1]! });
	}
	return out;
}
