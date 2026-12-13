/**
 * The trams' trains as drawn (#1016): each a mesh of its own, slid along its
 * track by index.ts from the same clock the run reads (core/city/trams), so
 * the car a pilot walks in is the car drawn. Built once here, in the train's
 * own frame: x along the line from its middle, y and z the world's.
 *
 * A car is rounder than the box it was (#932): a cross-section with a
 * skirt over the beam, straight sides, a bevelled roof, swept along the car
 * and pulled in at both ends to a rounded nose. Down each side runs a dark
 * window band of glass panes between pillars, wrapping round the noses; the
 * glass is its own see-through mesh. Inside: a floor level with the island,
 * walls, a ceiling and the end walls, facing in. The doors' leaves on the
 * island side are their own meshes, slid open and shut; the far side's are
 * drawn shut in the body.
 *
 * Silhouette and colours are guesses (taste:silhouettes, Taste.md).
 */
import { platformTop, trackZ, TRAM, type Track, type Tram } from '../../core/city/levels';
import {
	CABIN,
	carFittings,
	carSpans,
	doorSide,
	TRAM_CAR,
	type FittingKind
} from '../../core/city/trams';
import { Geo, P, rgb, type FaceStyle, type V3 } from './geometry';

const COLOURS = {
	/** The body: the cars' cream (#297). */
	body: rgb('#f2efe6'),
	/** The skirt over the beam: the awnings' teal. */
	skirt: rgb('#3f9c9a'),
	/** The window band's pillars and frames. */
	band: rgb('#2d3a40'),
	roof: rgb('#d8d5cd'),
	/** The leaves: teal under a dark pane. */
	leaf: rgb('#3f9c9a'),
	pane: rgb('#41505c'),
	/** Inside: pale walls, a warm grey floor, a light ceiling. */
	wall: rgb('#d9d4c6'),
	floor: rgb('#8d8a84'),
	ceiling: rgb('#ece9e0')
} as const;

/**
 * The fittings' colours (#1088), guesses (taste:materials): wine-red moquette
 * on the benches against the cream and teal, brushed-steel poles and rails,
 * teal strap bands with pale handles, a dark console, warm ceiling light, and
 * ad cards in muted print colours over the windows.
 */
const FITTING_COLOURS: Record<Exclude<FittingKind, 'ad'>, ReturnType<typeof rgb>> = {
	seat: rgb('#8a3b40'),
	back: rgb('#7a3338'),
	pole: rgb('#c4c8cc'),
	rail: rgb('#c4c8cc'),
	hanger: rgb('#aeb3b8'),
	band: rgb('#3f9c9a'),
	handle: rgb('#f2efe6'),
	console: rgb('#2d3a40'),
	light: rgb('#fff4dc'),
	map: rgb('#f7f5ee')
};
/** The ad cards, in turn along a wall. */
const ADS = ['#e7c35a', '#7fb0c9', '#e29b7d', '#a9c48a', '#d9d4c6'].map(rgb);

const style = (color: FaceStyle['color']): FaceStyle => ({ color, pattern: P.plain, ink: false });

/** The rounded noses' length (m) at each end of a car. */
export const NOSE = 1.4;

/** One train's geometry: the body, the two sets of leaves that slide open (toward -x, toward +x), the glass. */
export interface TrainGeometry {
	readonly body: Geo;
	readonly leaves: readonly [Geo, Geo];
	readonly glass: Geo;
}

type Pt = readonly [number, number];

/** The cross-section's half, from the skirt's foot up to the roof's middle: (out from the middle, height). */
function profile(t: Tram): Pt[] {
	const w = TRAM.car.width / 2;
	const floor = platformTop(t);
	const top = t.y + TRAM.car.height;
	return [
		[w - 0.25, t.y - TRAM.car.skirt],
		[w, t.y - 0.75],
		[w, floor],
		[w, floor + 0.9],
		[w, floor + TRAM_CAR.door.height],
		[w - 0.12, top - 0.4],
		[w - 0.6, top],
		[0, top]
	];
}

/** Which band of the cross-section each segment is: 0-1 the skirt, 2 the lower body, 3 the windows, 4-5 the upper body, 6 the roof. */
const WINDOWS = 3;

/** The cross-section `e` metres in from a car's end: pulled in toward a rounded nose, the roof lowered a little. */
function pulled(p: readonly Pt[], e: number): Pt[] {
	if (e >= NOSE) return [...p];
	const u = 1 - e / NOSE;
	const round = Math.sqrt(Math.max(0, 1 - u * u));
	const k = 0.55 + 0.45 * round;
	return p.map(([z, y], i) => [z * k, i >= 5 ? y - (1 - round) * 0.3 * (i === 5 ? 0.6 : 1) : y]);
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A quad facing roughly `toward`: wound whichever way makes it so. */
function quad(g: Geo, a: V3, b: V3, c: V3, d: V3, s: FaceStyle, toward: V3) {
	const n = cross(sub(d, a), sub(b, a));
	if (dot(n, toward) >= 0) g.quad(a, b, c, d, s);
	else g.quad(a, d, c, b, s);
}

/** A flat convex polygon facing roughly `toward`. */
function poly(g: Geo, points: V3[], s: FaceStyle, toward: V3) {
	if (points.length < 3) return;
	const n = cross(sub(points[points.length - 1]!, points[0]!), sub(points[1]!, points[0]!));
	const pts = dot(n, toward) >= 0 ? points : [...points].reverse();
	const uv = pts.map((p) => [p[2], p[1]] as const);
	g.poly(pts, s, uv, [1, 1]);
}

/** Spans along x of one car: what each stretch of its side is. */
type Kind = 'door' | 'pane' | 'pillar' | 'nose';

/** A car's side split along x, from `a` to `b` (train frame): noses, pillars and panes, doorways. */
function sideSpans(a: number, b: number): { x0: number; x1: number; kind: Kind }[] {
	const mid = (a + b) / 2;
	const half = TRAM_CAR.door.width / 2;
	const doors = TRAM_CAR.doors.map((d) => [mid + d - half, mid + d + half] as const);
	const out: { x0: number; x1: number; kind: Kind }[] = [];
	const pillar = 0.22;
	const windows = (r0: number, r1: number) => {
		const n = Math.max(1, Math.round((r1 - r0 - pillar) / 1.7));
		const pane = (r1 - r0 - (n + 1) * pillar) / n;
		let x = r0;
		for (let i = 0; i < n; i++) {
			out.push({ x0: x, x1: x + pillar, kind: 'pillar' });
			out.push({ x0: x + pillar, x1: x + pillar + pane, kind: 'pane' });
			x += pillar + pane;
		}
		out.push({ x0: x, x1: r1, kind: 'pillar' });
	};
	let from = a + NOSE;
	for (const [d0, d1] of doors) {
		windows(from, d0);
		out.push({ x0: d0, x1: d1, kind: 'door' });
		from = d1;
	}
	windows(from, b - NOSE);
	return out;
}

/** The nose's slices, from the car's end in: eased, so the curve is finest where it turns most. */
const NOSE_SLICES = [0, 0.12, 0.35, 0.7, 1.05, NOSE];

/**
 * The x stations the cross-section is swept through along a car from `a` to
 * `b`, each with how far it is in from the nearer end: the nose's slices at
 * each end, ending at `a + NOSE` and `b - NOSE`. The step between those two is
 * the car's middle, the only one whose sides are split into spans; without
 * `b - NOSE` it reached a nose slice, was drawn as a nose and closed the
 * doorways with body and glass (#1087).
 */
export function sweepStations(a: number, b: number): { x: number; e: number }[] {
	return [
		...NOSE_SLICES.map((e) => ({ x: a + e, e })),
		...[...NOSE_SLICES].reverse().map((e) => ({ x: b - e, e }))
	];
}

/** How far (m) each island-side leaf slides as the doors open fully: into its wall, its edge showing. */
export const LEAF_SLIDE = TRAM_CAR.door.width / 2 - 0.05;

/** One train's geometry (#1016), in its own frame. */
export function trainGeometry(t: Tram, track: Track): TrainGeometry {
	const body = new Geo();
	const glass = new Geo();
	const leaves: [Geo, Geo] = [new Geo(), new Geo()];
	const c = trackZ(t, track);
	const w = TRAM.car.width / 2;
	const prof = profile(t);
	const floor = platformTop(t);
	const sill = prof[3]![1];
	const head = prof[4]![1];
	const ceiling = floor + CABIN.ceiling;
	const open = doorSide(track);
	const bandStyle = (seg: number, kind: Kind): FaceStyle =>
		seg <= 1
			? style(COLOURS.skirt)
			: seg === WINDOWS
				? style(COLOURS.band)
				: seg === 6
					? style(COLOURS.roof)
					: kind === 'door'
						? style(COLOURS.band)
						: style(COLOURS.body);
	const glassStyle: FaceStyle = { color: [1, 1, 1], pattern: P.plain };
	const inside = (col: FaceStyle['color']) => style(col);

	for (const [index, car] of carSpans().entries()) {
		const a = car.a,
			b = car.b;
		// The sides and roof: the cross-section swept from one end to the other.
		// Both noses keep their last slice, so the stretch between them is
		// its own step, cut into doorways, panes and pillars (#1087).
		const xs = sweepStations(a, b);
		const spans = sideSpans(a, b);
		const strip = (x0: number, e0: number, x1: number, e1: number, kind: Kind) => {
			const p0 = pulled(prof, e0),
				p1 = pulled(prof, e1);
			for (const s of [-1, 1] as const) {
				for (let g = 0; g < p0.length - 1; g++) {
					const q = (p: Pt, x: number): V3 => [x, p[1], c + s * p[0]];
					const A = q(p0[g]!, x0),
						B = q(p1[g]!, x1),
						Cc = q(p1[g + 1]!, x1),
						E = q(p0[g + 1]!, x0);
					const out: V3 = [0, g === 6 ? 1 : 0.3 * (g >= 4 ? 1 : 0), s];
					if (kind === 'door' && (g === 2 || g === WINDOWS)) continue;
					if (g === WINDOWS && (kind === 'pane' || kind === 'nose')) {
						quad(glass, A, B, Cc, E, glassStyle, out);
						continue;
					}
					quad(body, A, B, Cc, E, bandStyle(g, kind), out);
				}
				// Under the skirt, beside the beam.
				const z0 = p0[0]![0],
					z1 = p1[0]![0];
				const inner = TRAM.beam / 2 + 0.05;
				if (z0 > inner && z1 > inner) {
					const y = p0[0]![1];
					quad(
						body,
						[x0, y, c + s * inner],
						[x1, y, c + s * inner],
						[x1, y, c + s * z1],
						[x0, y, c + s * z0],
						style(COLOURS.skirt),
						[0, -1, 0]
					);
				}
			}
		};
		for (let i = 0; i + 1 < xs.length; i++) {
			const p = xs[i]!,
				q = xs[i + 1]!;
			if (p.e < NOSE || q.e < NOSE) {
				strip(p.x, p.e, q.x, q.e, 'nose');
				continue;
			}
			for (const sp of spans) strip(sp.x0, NOSE, sp.x1, NOSE, sp.kind);
		}
		// The ends: the cross-section at the car's very end, closed; its window band glass.
		for (const [x, dir] of [
			[a, -1],
			[b, 1]
		] as const) {
			const p = pulled(prof, 0);
			const at = (i: number, s: number): V3 => [x, p[i]![1], c + s * p[i]![0]];
			const face: V3 = [dir, 0, 0];
			poly(
				body,
				[at(0, -1), at(1, -1), at(2, -1), at(3, -1), at(3, 1), at(2, 1), at(1, 1), at(0, 1)],
				style(COLOURS.body),
				face
			);
			poly(glass, [at(3, -1), at(4, -1), at(4, 1), at(3, 1)], glassStyle, face);
			poly(
				body,
				[at(4, -1), at(5, -1), at(6, -1), at(7, -1), at(6, 1), at(5, 1), at(4, 1)],
				style(COLOURS.body),
				face
			);
		}

		// Inside, all facing in.
		const i0 = a + TRAM_CAR.end,
			i1 = b - TRAM_CAR.end;
		const zi = CABIN.inner;
		quad(
			body,
			[i0, floor, c - zi],
			[i1, floor, c - zi],
			[i1, floor, c + zi],
			[i0, floor, c + zi],
			inside(COLOURS.floor),
			[0, 1, 0]
		);
		quad(
			body,
			[i0, ceiling, c - zi],
			[i1, ceiling, c - zi],
			[i1, ceiling, c + zi],
			[i0, ceiling, c + zi],
			inside(COLOURS.ceiling),
			[0, -1, 0]
		);
		for (const [x, dir] of [
			[i0, 1],
			[i1, -1]
		] as const)
			quad(
				body,
				[x, floor, c - zi],
				[x, floor, c + zi],
				[x, ceiling, c + zi],
				[x, ceiling, c - zi],
				inside(COLOURS.wall),
				[dir, 0, 0]
			);
		for (const s of [-1, 1] as const) {
			const z = c + s * zi;
			const toward: V3 = [0, 0, -s];
			// Over the windows and doors, the whole way.
			quad(
				body,
				[i0, head, z],
				[i1, head, z],
				[i1, ceiling, z],
				[i0, ceiling, z],
				inside(COLOURS.wall),
				toward
			);
			for (const sp of spans) {
				const x0 = Math.max(i0, sp.x0),
					x1 = Math.min(i1, sp.x1);
				if (x1 <= x0) continue;
				if (sp.kind === 'door') {
					// The doorway's jambs and head, across the wall.
					for (const [x, dir] of [
						[x0, 1],
						[x1, -1]
					] as const)
						quad(
							body,
							[x, floor, c + s * w],
							[x, floor, z],
							[x, head, z],
							[x, head, c + s * w],
							style(COLOURS.band),
							[dir, 0, 0]
						);
					quad(
						body,
						[x0, head, c + s * w],
						[x1, head, c + s * w],
						[x1, head, z],
						[x0, head, z],
						style(COLOURS.band),
						[0, -1, 0]
					);
					continue;
				}
				quad(
					body,
					[x0, floor, z],
					[x1, floor, z],
					[x1, sill, z],
					[x0, sill, z],
					inside(COLOURS.wall),
					toward
				);
				if (sp.kind === 'pillar')
					quad(
						body,
						[x0, sill, z],
						[x1, sill, z],
						[x1, head, z],
						[x0, head, z],
						style(COLOURS.band),
						toward
					);
			}
			// The leaves: shut on the far side; on the island's, their own meshes to slide.
			const half = TRAM_CAR.door.width / 2;
			const zo = c + s * (w - 0.05),
				zn = c + s * (w - 0.13);
			for (const sp of spans) {
				if (sp.kind !== 'door') continue;
				for (const [k, x0, x1] of [
					[0, sp.x0, sp.x0 + half],
					[1, sp.x1 - half, sp.x1]
				] as const) {
					const g = s === open ? leaves[k] : body;
					const za = Math.min(zo, zn),
						zb = Math.max(zo, zn);
					g.box(
						x0 + 0.01,
						x1 - 0.01,
						floor,
						sill,
						za,
						zb,
						style(COLOURS.leaf),
						style(COLOURS.leaf)
					);
					g.box(x0 + 0.01, x1 - 0.01, sill, head, za, zb, style(COLOURS.pane), style(COLOURS.pane));
				}
			}
		}
		furnish(body, carFittings(index), (a + b) / 2, floor, c);
	}
	return { body, leaves, glass };
}

/**
 * A car's fittings (#1088) into its body: each a box, only the faces that
 * can be seen (no undersides, no backs against a wall), in the car's middle
 * `mid`, on its floor, across from the track's middle `c`. Part of the
 * body's mesh, so they cost triangles and no draw call.
 */
export function furnish(
	g: Geo,
	fits: ReturnType<typeof carFittings>,
	mid: number,
	floor: number,
	c: number
) {
	let ad = 0;
	for (const f of fits) {
		const x0 = mid + f.x0,
			x1 = mid + f.x1,
			y0 = floor + f.y0,
			y1 = floor + f.y1,
			z0 = c + f.z0,
			z1 = c + f.z1;
		// Which way the wall is, for the pieces flat on it or against it.
		const out = f.z0 + f.z1 > 0 ? 1 : -1;
		const wallSide = out > 0 ? 'z1' : 'z0';
		const inward: V3 = [0, 0, -out];
		switch (f.kind) {
			case 'ad':
			case 'map': {
				const col = f.kind === 'ad' ? ADS[ad++ % ADS.length]! : FITTING_COLOURS.map;
				const z = out > 0 ? z0 : z1;
				quad(g, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], style(col), inward);
				if (f.kind === 'map') {
					// The line, teal, across the map with its stops.
					const zl = z - out * 0.004;
					const ym = (y0 + y1) / 2;
					quad(
						g,
						[x0 + 0.06, ym - 0.015, zl],
						[x1 - 0.06, ym - 0.015, zl],
						[x1 - 0.06, ym + 0.015, zl],
						[x0 + 0.06, ym + 0.015, zl],
						style(COLOURS.skirt),
						inward
					);
				}
				break;
			}
			case 'light':
				g.quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], {
					color: FITTING_COLOURS.light,
					pattern: P.light,
					ink: false
				});
				break;
			case 'seat':
			case 'back':
				g.box(
					x0,
					x1,
					y0,
					y1,
					z0,
					z1,
					style(FITTING_COLOURS[f.kind]),
					style(FITTING_COLOURS[f.kind]),
					{
						skip: [wallSide]
					}
				);
				break;
			case 'console': {
				// A desk sloping down from the end window toward the driver.
				const toward = f.x0 + f.x1 > 0 ? 'x0' : 'x1';
				g.wedge(
					x0,
					x1,
					y0,
					y1,
					z0,
					z1,
					toward,
					0.25,
					style(FITTING_COLOURS.console),
					style(COLOURS.pane)
				);
				break;
			}
			default:
				// Poles, rails, hangers and straps: thin bars, their sides only.
				g.box(
					x0,
					x1,
					y0,
					y1,
					z0,
					z1,
					style(FITTING_COLOURS[f.kind]),
					style(FITTING_COLOURS[f.kind]),
					{
						top: false
					}
				);
		}
	}
}
