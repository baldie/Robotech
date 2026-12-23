// The way into Macross City high on the end wall (#594), seen from inside the
// hold: a torn wound in the wall's plating, backed by a grey plate that seals it to the frame, plates
// peeled back into the hold round it, and set in it a heavy hazard-striped
// frame with two blast doors that slide apart into the frame's sides, their
// meeting edges cut to interlock (#2776, core/arrival/seam). A raid's hole
// (#834) is sealed by two leaves of the same kind.
// Plain arrays, so a test can check them without a GPU.
//
// Cut into the city's own wall only inside the doorway (#1398, render/city
// `breaches`), where the space diorama's box stands behind it (./space.ts):
// the fighter and every wave fly in out of its depth between open doors.
//
// Taste call (taste:silhouettes, taste:colour-lighting): the look is a guess,
// not yet seen by David. Hard-edged and industrial like the city's shutters
// (#420): pale blue-grey ribbed leaves, a black-and-yellow hazard edge.
import { seeded } from '../../core/breach/random';
import type { CeilingBreach } from '../../core/arrival/arrival';
import type { HoleGeometry } from './hole';
import { breachOpening, DIORAMA, DOOR_FRAME_BAR } from '../../core/arrival/diorama';
import { leafBack, seamAt, seamLine } from '../../core/arrival/seam';

/** Points round the wound's torn rim. */
const RIM = 36;
/** The frame's bars, metres wide, and how far they stand proud of the wall. */
export const FRAME = { bar: DOOR_FRAME_BAR, proud: 2.6 } as const;
/** The leaves' face, this far proud of the wall (behind the frame's face). */
export const LEAF_PROUD = 1.4;
const SOOT_PROUD = 0.3;
/** How far a raid shutter's outer edges turn back (#2776): into the soot's plane, short of the space box's mouth. */
export const SHUTTER_LIP = LEAF_PROUD - (SOOT_PROUD + DIORAMA.proud) / 2;

const DARK: readonly [number, number, number] = [0.012, 0.014, 0.018];
const SOOT: readonly [number, number, number] = [0.06, 0.055, 0.05];
/** The backing plate that seals the wound round the frame (#2278): bare grey metal, no glow. */
const BACKING: readonly [number, number, number] = [0.3, 0.32, 0.34];
/** The torn edge of that plate, brighter where the metal is freshly exposed. */
const BARE: readonly [number, number, number] = [0.5, 0.52, 0.55];
/** The hold's wall paint (render/city build.ts C.wall, #9fada7), in shadow: peeled plates. */
const PLATE: readonly [number, number, number] = [0.42, 0.47, 0.45];
const STEEL: readonly [number, number, number] = [0.2, 0.22, 0.24];
const YELLOW: readonly [number, number, number] = [0.95, 0.72, 0.08];
const BLACK: readonly [number, number, number] = [0.05, 0.05, 0.05];
const SLAT: readonly [number, number, number] = [0.62, 0.68, 0.74];
const GROOVE: readonly [number, number, number] = [0.3, 0.33, 0.37];

class Builder implements HoleGeometry {
	positions: number[] = [];
	colors: number[] = [];
	indices: number[] = [];
	vertex(x: number, y: number, z: number, c: readonly number[]): number {
		this.positions.push(x, y, z);
		this.colors.push(c[0]!, c[1]!, c[2]!, 1);
		return this.positions.length / 3 - 1;
	}
	/** A flat four-cornered face, one colour. */
	quad(a: number[], b: number[], c: number[], d: number[], colour: readonly number[]) {
		const [i, j, k, l] = [a, b, c, d].map((p) => this.vertex(p[0]!, p[1]!, p[2]!, colour));
		this.indices.push(i!, j!, k!, i!, k!, l!);
	}
}

/** The opening's frame on the wall: `at(u, v, d)` is u across, v up, d into the hold. */
function frameOf(breach: CeilingBreach) {
	const h = breach.heading;
	const { hole } = breach;
	return (u: number, v: number, d: number): number[] => [
		hole.x + h.x * d - h.z * u,
		hole.y + v,
		hole.z + h.z * d + h.x * u
	];
}

/** Half the doorway between the frame's bars: across (u) and up (v). */
export function doorway(breach: CeilingBreach): { u: number; v: number } {
	return breachOpening(breach, true);
}

/**
 * The torn rim round the frame, in the wall's plane: a squarish ring (a
 * superellipse) just outside the frame, its radius wandering out by up to a
 * third, so the wound is ragged and the frame sits square in it.
 */
export function woundRim(breach: CeilingBreach, seed = 5940): { u: number; v: number }[] {
	const rnd = seeded(seed);
	const out: { u: number; v: number }[] = [];
	const A = breach.half.z;
	const B = breach.half.y ?? 0;
	for (let i = 0; i < RIM; i++) {
		const a = (i / RIM) * Math.PI * 2;
		const c = Math.cos(a),
			s = Math.sin(a);
		const r = 1.15 + rnd() * (i % 2 ? 0.32 : 0.12);
		out.push({
			u: Math.sign(c) * Math.abs(c) ** 0.2 * A * r,
			v: Math.sign(s) * Math.abs(s) ** 0.2 * B * r
		});
	}
	return out;
}

/**
 * The wound and the frame: drawn once, never moving. A raid's hole (#834)
 * passes its own `seed`, so no two tear alike, and no `frame`: its shutter's
 * leaves (./index raidHole) slam straight into the torn plating.
 */
export function wallGeometry(
	breach: CeilingBreach,
	options: {
		readonly frame?: boolean;
		readonly seed?: number;
		/**
		 * The opening cut through the wall behind (#1398, core/arrival/diorama),
		 * half across and up: the dark is a ring round it, not a fan over it,
		 * so the space behind shows through. Absent: the dark fills the wound.
		 */
		readonly open?: { readonly u: number; readonly v: number };
	} = {}
): HoleGeometry {
	const g = new Builder();
	const at = frameOf(breach);
	const seed = options.seed ?? 5940;
	const rim = woundRim(breach, seed);
	// The backing plate (#2278): solid grey metal from the opening's edge out to
	// the ragged rim, so the frame meets material on all four sides, corners
	// included. Its torn edge is bare metal, not a glow. Where no opening is cut
	// (the doorway behind is dark), the doorway itself is filled dark.
	const v = (p: number[], c: readonly number[]) => g.vertex(p[0]!, p[1]!, p[2]!, c);
	const open = options.open ?? doorway(breach);
	if (!options.open) {
		g.quad(
			at(-open.u, -open.v, SOOT_PROUD),
			at(open.u, -open.v, SOOT_PROUD),
			at(open.u, open.v, SOOT_PROUD),
			at(-open.u, open.v, SOOT_PROUD),
			DARK
		);
	}
	// Each rim point's way in, put on the opening's edge: the plate's inner side.
	const mouth = rim.map((p) => {
		const k = 1 / Math.max(Math.abs(p.u) / open.u, Math.abs(p.v) / open.v);
		return v(at(p.u * k, p.v * k, SOOT_PROUD), BACKING);
	});
	const inner = rim.map((p) => v(at(p.u * 0.9, p.v * 0.9, SOOT_PROUD), BACKING));
	const edge = rim.map((p) => v(at(p.u, p.v, SOOT_PROUD), BARE));
	for (let i = 0; i < RIM; i++) {
		const j = (i + 1) % RIM;
		g.indices.push(mouth[i]!, inner[i]!, inner[j]!, mouth[i]!, inner[j]!, mouth[j]!);
		g.indices.push(inner[i]!, edge[i]!, edge[j]!, inner[i]!, edge[j]!, inner[j]!);
	}
	// Scorch (#2278): soot tongues licking out from the rim over the hull, on
	// their own stream so the tear above keeps its shape.
	const burn = seeded(seed + 2);
	for (let i = 0; i < RIM; i++) {
		const a = rim[i]!;
		const b = rim[(i + 1) % RIM]!;
		// Every other stretch only, and straight out from the middle, so no two tongues overlap.
		if (i % 2 || burn() > 0.7) continue;
		const mid = { u: (a.u + b.u) / 2, v: (a.v + b.v) / 2 };
		const n = Math.hypot(mid.u, mid.v) || 1;
		const reach = 3 + burn() * 7;
		const tip = at(mid.u + (mid.u / n) * reach, mid.v + (mid.v / n) * reach, SOOT_PROUD);
		const shade = 0.7 + burn() * 0.6;
		const c = SOOT.map((x) => x * shade);
		g.indices.push(v(at(a.u, a.v, SOOT_PROUD), c), v(at(b.u, b.v, SOOT_PROUD), c), v(tip, c));
	}
	// Torn plates: one off each stretch of rim, peeled back into the hold and out.
	const rnd = seeded(seed + 1);
	for (let i = 0; i < RIM; i++) {
		const a = rim[i]!;
		const b = rim[(i + 1) % RIM]!;
		const mid = { u: (a.u + b.u) / 2, v: (a.v + b.v) / 2 };
		const n = Math.hypot(mid.u, mid.v) || 1;
		const length = 4 + rnd() * 12;
		const peel = ((30 + rnd() * 45) * Math.PI) / 180;
		const out = length * Math.cos(peel);
		const tip = at(
			mid.u + (mid.u / n) * out + (rnd() - 0.5) * 3,
			mid.v + (mid.v / n) * out + (rnd() - 0.5) * 3,
			length * Math.sin(peel)
		);
		const shade = 0.75 + rnd() * 0.35;
		const p = v(at(a.u, a.v, SOOT_PROUD + 0.1), BARE);
		const q = v(at(b.u, b.v, SOOT_PROUD + 0.1), BARE);
		const t = v(
			tip,
			PLATE.map((c) => c * shade)
		);
		g.indices.push(p, q, t);
	}
	if (options.frame === false) return g;
	// The frame: four bars standing proud, hazard-striped across the top and
	// the foot, plain steel up the sides, each with its reveal into the doorway.
	const A = breach.half.z;
	const B = breach.half.y ?? 0;
	const { bar, proud } = FRAME;
	const front = (u0: number, u1: number, v0: number, v1: number, c: readonly number[]) =>
		g.quad(at(u0, v0, proud), at(u1, v0, proud), at(u1, v1, proud), at(u0, v1, proud), c);
	const stripes = (v0: number, v1: number) => {
		const step = 5;
		for (let u = -A, k = 0; u < A - 1e-6; u += step, k++)
			front(u, Math.min(A, u + step), v0, v1, k % 2 ? BLACK : YELLOW);
	};
	stripes(B - bar, B);
	stripes(-B, -B + bar);
	front(-A, -A + bar, -B + bar, B - bar, STEEL);
	front(A - bar, A, -B + bar, B - bar, STEEL);
	// The reveals: the bars' inner faces, from the wall out to their face.
	const { u: du, v: dv } = doorway(breach);
	const dim = STEEL.map((c) => c * 0.6);
	g.quad(at(-du, dv, 0), at(du, dv, 0), at(du, dv, proud), at(-du, dv, proud), dim);
	g.quad(at(-du, -dv, 0), at(du, -dv, 0), at(du, -dv, proud), at(-du, -dv, proud), dim);
	g.quad(at(-du, -dv, 0), at(-du, dv, 0), at(-du, dv, proud), at(-du, -dv, proud), dim);
	g.quad(at(du, -dv, 0), at(du, dv, 0), at(du, dv, proud), at(du, -dv, proud), dim);
	// ...and their outer faces, so the frame reads as a block from the side.
	g.quad(at(-A, B, 0), at(A, B, 0), at(A, B, proud), at(-A, B, proud), STEEL);
	g.quad(at(-A, -B, 0), at(A, -B, 0), at(A, -B, proud), at(-A, -B, proud), STEEL);
	g.quad(at(-A, -B, 0), at(-A, B, 0), at(-A, B, proud), at(-A, -B, proud), STEEL);
	g.quad(at(A, -B, 0), at(A, B, 0), at(A, B, proud), at(A, -B, proud), STEEL);
	return g;
}

/** Ribs up a leaf: pale slats with a dark groove between each. */
const SLATS = 12;

/** Two leaves as they stand shut, and which way each vertex goes as they open. */
export interface LeavesGeometry extends HoleGeometry {
	/** Per vertex: -1 and 1 go with the left and the right leaf's meeting edge; 0 stays at the opening's side. */
	readonly slides: number[];
}

class LeavesBuilder extends Builder implements LeavesGeometry {
	slides: number[] = [];
	/** A flat face whose corners `a` and `d` go one way, `b` and `c` another. */
	panel(a: number[], b: number[], c: number[], d: number[], ad: number, bc: number, k: Colour) {
		this.quad(a, b, c, d, k);
		this.slides.push(ad, bc, bc, ad);
	}
}
type Colour = readonly number[];

/** The heights in `list` and the seam's corners, once each, foot to top. */
function rows(v: number, list: readonly number[]): number[] {
	const all = [...list, ...seamLine(v).map((p) => p.y)].sort((a, b) => a - b);
	return all.filter((y, i) => i === 0 || y - all[i - 1]! > 1e-6);
}

/**
 * The two leaves of an opening `u` by `v` (its halves across and up), shut:
 * x is into the hold, y up, z across. Pale ribbed slats, each leaf running
 * from the opening's side to the seam (#2776, core/arrival/seam), where the
 * left one's tooth fits the right one's recess: both take their edge from the
 * same line at the same heights, so shut there is no crack between them.
 * `lip`: how far their outer edges turn back toward the wall, for an opening
 * with no frame round it: no ray slips in behind them.
 */
export function leavesGeometry(u: number, v: number, lip = 0): LeavesGeometry {
	const g = new LeavesBuilder();
	const pitch = (2 * v) / SLATS;
	const cuts: number[] = [];
	for (let k = 0; k < SLATS; k++) cuts.push(-v + k * pitch, -v + (k + 0.12) * pitch);
	const ys = rows(v, [...cuts, v]);
	for (const side of [-1, 1]) {
		const out = side * u;
		for (let i = 0; i + 1 < ys.length; i++) {
			const y0 = ys[i]!;
			const y1 = ys[i + 1]!;
			const up = ((y0 + y1) / 2 + v) / pitch;
			const c = up - Math.floor(up) < 0.12 ? GROOVE : SLAT;
			g.panel(
				[0, y0, out],
				[0, y0, seamAt(y0, v)],
				[0, y1, seamAt(y1, v)],
				[0, y1, out],
				0,
				side,
				c
			);
		}
		if (lip <= 0) continue;
		for (const y of [-v, v])
			g.panel([0, y, out], [0, y, 0], [-lip, y, 0], [-lip, y, out], 0, side, GROOVE);
		g.panel([0, -v, out], [0, v, out], [-lip, v, out], [-lip, -v, out], 0, 0, GROOVE);
	}
	return g;
}

/** The hazard band along each meeting edge: how wide, and its steel lip on the seam itself, metres. */
export const EDGE = { width: 2, lip: 0.45 } as const;

/**
 * The leaves' meeting edges, a hand proud of them: a black-and-yellow band
 * following the seam round the tooth and into the recess, behind a thin lip of
 * bare metal, paler on the toothed leaf: the line where the two lock is metal
 * on metal, never dark enough to read as a gap.
 */
export function edgesGeometry(v: number): LeavesGeometry {
	const g = new LeavesBuilder();
	const line = seamLine(v);
	for (const side of [-1, 1]) {
		// The seam moved `d` metres into this leaf, square to itself, its corners mitred.
		const inset = (d: number) =>
			line.map((p, i) => {
				const normal = (a: number) => {
					const q = line[a]!;
					const r = line[a + 1]!;
					const l = Math.hypot(r.y - q.y, r.across - q.across);
					return { y: (-side * (r.across - q.across)) / l, across: (side * (r.y - q.y)) / l };
				};
				const m = normal(Math.max(0, i - 1));
				const n = normal(Math.min(line.length - 2, i));
				const k = d / (1 + m.y * n.y + m.across * n.across);
				return { y: p.y + k * (m.y + n.y), across: p.across + k * (m.across + n.across) };
			});
		const lip = inset(EDGE.lip);
		const back = inset(EDGE.width);
		let stripe = 0;
		for (let i = 0; i + 1 < line.length; i++) {
			const at = (l: typeof line, t: number) => [
				0.05,
				l[i]!.y + (l[i + 1]!.y - l[i]!.y) * t,
				l[i]!.across + (l[i + 1]!.across - l[i]!.across) * t
			];
			g.panel(
				at(line, 0),
				at(lip, 0),
				at(lip, 1),
				at(line, 1),
				side,
				side,
				side < 0 ? BARE : BACKING
			);
			const long = Math.hypot(line[i + 1]!.y - line[i]!.y, line[i + 1]!.across - line[i]!.across);
			const bands = Math.max(1, Math.round(long / 2.6));
			for (let b = 0; b < bands; b++)
				g.panel(
					at(lip, b / bands),
					at(back, b / bands),
					at(back, (b + 1) / bands),
					at(lip, (b + 1) / bands),
					side,
					side,
					stripe++ % 2 ? BLACK : YELLOW
				);
		}
	}
	return g;
}

/**
 * The leaves' vertices `shut` 0 (open) to 1, into `out`: each meeting edge
 * back from the seam, and never past the opening's side `u`, where it goes in.
 */
export function slideLeaves(
	g: LeavesGeometry,
	shut: number,
	u: number,
	v: number,
	out: Float32Array
): void {
	const back = leafBack(shut, u, v);
	for (let i = 0; i < g.slides.length; i++) {
		const side = g.slides[i]!;
		const z = g.positions[3 * i + 2]! + side * back;
		out[3 * i] = g.positions[3 * i]!;
		out[3 * i + 1] = g.positions[3 * i + 1]!;
		out[3 * i + 2] = side < 0 ? Math.max(-u, z) : side > 0 ? Math.min(u, z) : z;
	}
}
