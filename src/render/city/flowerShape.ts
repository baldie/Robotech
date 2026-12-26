// The Flowers of Life's shapes (#3227), made in code: thin green vines wound
// into upright stalks, pink star flowers that open and shut, and the knobbly
// seed pod at the heart. Where a patch's stalks stand is the core's
// (core/earth/flowers); here is only what grows on them.
//
// Flat faces for the city's bands of light. Only a petal's own outline is
// inked: ink on every side of a vine is a black scribble from across a street.
// Taste call (silhouettes, colour-lighting): a guess, not yet seen by David.
import { seeded } from '../../core/breach/random';
import { PATCH, type Patch, type Stalk } from '../../core/earth/flowers';
import { LEAN, UPRIGHT, type Lean } from './flowerLean';
import { rgb, type RGB } from './geometry';
import { geometry, type Geometry } from './supplyView';

export const FLOWER_LOOK = {
	vine: rgb('#5f9a3c'),
	dark: rgb('#3f7434'),
	leaf: rgb('#7db04a'),
	petal: rgb('#ff4f93'),
	pale: rgb('#ffb9d2'),
	heart: rgb('#ffcf3a'),
	/** A bare plant's flowers, shut. */
	dull: rgb('#8f6f74'),
	/** A torn one's, calling. */
	hot: rgb('#ff3f9c'),
	/** Its flowers are this much brighter than their paint, open and shut: they carry to the end of a street, even in a house's shade. */
	lift: [1.55, 1.15],
	/** The pod, its middle to its knobs (m). */
	pod: 0.13,
	/** The most flowers to a patch, and on a weak device. */
	flowers: 72,
	flowersLow: 40
} as const;

type P = readonly [number, number, number];
type Made = ReturnType<typeof geometry>;
type Rnd = () => number;
const TURN = 2 * Math.PI;

const plus = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: P, b: P): P => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const unit = (a: P): P => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
const blend = (a: RGB, b: RGB, k: number): RGB => [
	a[0] + (b[0] - a[0]) * k,
	a[1] + (b[1] - a[1]) * k,
	a[2] + (b[2] - a[2]) * k
];
/** The way out from a middle at `a` round it, on the level, and `up`. */
const outward = (a: number, up = 0): P => [Math.sin(a), up, Math.cos(a)];
/** Two ways square to `d`, and to each other. */
function squareTo(d: P): [P, P] {
	const u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
	return [u, cross(d, u)];
}
/** `r` from `c` at `a` round it, in the plane of `u` and `v`. */
const round = (c: P, [u, v]: readonly [P, P], a: number, r: number): P =>
	plus(plus(c, u, Math.cos(a) * r), v, Math.sin(a) * r);
/** How far a flower stands off its stem (m): it turns about its foot. */
const STEM = 0.14;
const NO_INK = [false, false, false] as const;

/** A vine along `path`, `thick` at its foot (m) and thinning to its tip. */
function vine(g: Made, path: readonly P[], thick: number, sides: number, color: RGB): void {
	const end = path.length - 1;
	const rings = path.map((p, i) => {
		const along = unit(plus(path[Math.min(i + 1, end)]!, path[Math.max(i - 1, 0)]!, -1));
		const plane = squareTo(along);
		const r = thick * (1 - (0.6 * i) / end);
		return Array.from({ length: sides }, (_, k) => round(p, plane, (k / sides) * TURN, r));
	});
	rings.slice(1).forEach((over, i) => {
		const under = rings[i]!;
		for (let k = 0; k < sides; k++) {
			const n = (k + 1) % sides;
			g.tri(under[k]!, under[n]!, over[n]!, color, NO_INK);
			g.tri(under[k]!, over[n]!, over[k]!, color, NO_INK);
		}
	});
}

/** A pointed leaf at `at`, `out` from its stem, `size` long (m). */
function leaf(g: Made, at: P, out: P, size: number): void {
	const side = unit(cross(out, [0, 1, 0]));
	const middle = plus(at, out, size * 0.45);
	const [l, r] = [plus(middle, side, size * 0.28), plus(middle, side, -size * 0.28)];
	g.tri(at, l, r, FLOWER_LOOK.dark, NO_INK);
	g.tri(l, plus(plus(at, out, size), [0, 1, 0], size * 0.25), r, FLOWER_LOOK.leaf, NO_INK);
}

/** One flower: its foot, the way it faces, a petal's length (m), how many, and its own turn. */
export interface Bloom {
	readonly at: P;
	readonly out: P;
	readonly size: number;
	readonly petals: number;
	readonly turn: number;
}

/** One or, three times in ten, three flowers together at `at`, facing out at `a` and `up`. */
function sprig(rnd: Rnd, at: P, a: number, up: number, size: number): Bloom[] {
	const three = rnd() < 0.3;
	return (three ? [-1, 0, 1] : [0]).map((k) => {
		const out = unit(outward(a + k * 0.75, up + (three && !k ? 0.5 : 0)));
		return {
			at: plus(at, out, STEM),
			out,
			size: size * (three ? 0.8 : 1),
			petals: rnd() < 0.5 ? 5 : 6,
			turn: rnd() * Math.PI
		};
	});
}

/** One stalk: three vines wound round one another, leaning a little out from the patch's middle. Returns the tip of its tallest. */
function stalk(g: Made, rnd: Rnd, s: Stalk, low: boolean): P {
	const steps = low ? 9 : 15;
	const lean = outward(Math.atan2(s.x, s.z));
	let tip: P = [s.x, s.tall, s.z];
	for (let k = 0; k < 3; k++) {
		const from = rnd() * TURN;
		const turns = (1.4 + rnd()) * TURN;
		// The first is the stalk's full height; the others stop short of it.
		const tall = s.tall * (k ? 0.8 + 0.2 * rnd() : 1);
		const path = Array.from({ length: steps + 1 }, (_, i): P => {
			const f = i / steps;
			// Wide at its foot, drawn in at its waist, and opening again at the top.
			const wide = 0.15 - 0.09 * Math.sin(Math.PI * Math.min(1, f * 1.15)) + 0.05 * f;
			const foot = plus([s.x, tall * f - 0.05, s.z], lean, 0.16 * f * f);
			return plus(foot, outward(from + turns * f), wide);
		});
		vine(g, path, 0.05, low ? 3 : 4, k === 1 ? FLOWER_LOOK.dark : FLOWER_LOOK.vine);
		for (let i = 2; i < steps; i += low ? 3 : 2)
			leaf(g, path[i]!, unit(outward(rnd() * TURN, 0.3)), 0.16 + 0.14 * rnd());
		if (!k) tip = path[steps]!;
	}
	return tip;
}

/** `n` flowers or a few more up a stalk: one over the top of it, on a stem from the vines' `tip`, the rest high up and facing out. */
function flowersOn(g: Made, rnd: Rnd, s: Stalk, tip: P, n: number): Bloom[] {
	const lean = Math.atan2(s.x, s.z);
	const out = outward(lean);
	const all = sprig(rnd, tip, lean, 1.6, 0.4);
	for (const { at } of all) vine(g, [tip, at], 0.02, 3, FLOWER_LOOK.vine);
	while (all.length < n) {
		const f = 0.3 + 0.68 * Math.sqrt(rnd());
		const a = lean + (rnd() - 0.5) * 4.4;
		const stem = plus([s.x, s.tall * f, s.z], out, 0.16 * f * f);
		all.push(...sprig(rnd, plus(stem, outward(a), 0.1), a, 0.25, 0.25 + 0.14 * rnd()));
	}
	return all;
}

/** The pod's stem, and runners out over the ground to the patch's edge. */
function groundVines(g: Made, rnd: Rnd, low: boolean): void {
	const sides = low ? 3 : 4;
	const top = PATCH.heart - FLOWER_LOOK.pod;
	for (const k of [0, 1]) {
		const wound = (i: number): P =>
			plus([0, (top * i) / 5, 0], outward(k * Math.PI + i * 1.1), 0.07);
		vine(g, [0, 1, 2, 3, 4, 5].map(wound), 0.05, sides, FLOWER_LOOK.dark);
	}
	const runners = low ? 7 : 12;
	for (let k = 0; k < runners; k++) {
		const from = ((k + rnd() * 0.6) / runners) * TURN;
		const far = PATCH.spread * (0.75 + 0.25 * rnd());
		const bend = (rnd() - 0.5) * 1.1;
		const path = Array.from({ length: 7 }, (_, i): P => {
			const f = i / 6;
			const y = 0.05 + 0.1 * Math.abs(Math.sin(f * 7 + k)) * (1 - f);
			return plus([0, y, 0], outward(from + bend * f * f), 0.25 + (far - 0.25) * f);
		});
		vine(g, path, 0.045, sides, k % 2 ? FLOWER_LOOK.vine : FLOWER_LOOK.dark);
		for (let i = 1; i < path.length; i += low ? 2 : 1)
			leaf(g, path[i]!, unit(outward(rnd() * TURN, 0.5)), 0.14 + 0.12 * rnd());
	}
}

/** A patch's vines, about its middle, and the flowers on them. */
export function patchShape(patch: Patch, low: boolean): { vines: Geometry; blooms: Bloom[] } {
	const g = geometry();
	const rnd = seeded(Math.floor(patch.seed * 2 ** 31) + 3227);
	const most = low ? FLOWER_LOOK.flowersLow : FLOWER_LOOK.flowers;
	const blooms = patch.stalks.flatMap((s) => {
		const tip = stalk(g, rnd, s, low);
		return flowersOn(g, rnd, s, tip, Math.floor(most / patch.stalks.length));
	});
	groundVines(g, rnd, low);
	return { vines: g, blooms: blooms.slice(0, most) };
}

/** How a patch's flowers are, each 0 to 1. */
export interface BloomState {
	/** Shut like a bud, to wide open. */
	readonly open: number;
	/** Pink, to a bare plant's dull colour. */
	readonly dull: number;
	/** Torn, and calling. */
	readonly flare: number;
}

/** `v` turned `by` radians about `axis` (a unit). */
const turned = (v: P, axis: P, by: number): P => {
	const [c, s] = [Math.cos(by), Math.sin(by)];
	const along = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2];
	const side = cross(axis, v);
	return [0, 1, 2].map(
		(i) => v[i]! * c + side[i]! * s + axis[i]! * along * (1 - c)
	) as unknown as P;
};

/**
 * How a flower facing `out` turns to face the way its patch leans (#3228): most
 * of the way, or as far as its stem lets it. The whole flower turns
 * together, so its petals never spin.
 */
function facing(out: P, lean: Lean): (v: P) => P {
	const far = Math.hypot(lean.x, lean.z);
	if (far < 1e-6) return (v) => v;
	const to = unit([lean.x, 0.12 * far, lean.z]);
	const axis = cross(out, to);
	const sin = Math.hypot(...axis);
	// One facing dead away turns about its own upright.
	const about: P = sin > 1e-3 ? unit(axis) : [0, 1, 0];
	const off = Math.atan2(sin, out[0] * to[0] + out[1] * to[1] + out[2] * to[2]);
	// Eased off toward dead away, where which way round it goes flips over.
	const most = LEAN.turn * Math.min(1, (Math.PI - off) / 0.7);
	const by = Math.min(off * LEAN.round, most) * Math.min(1, far);
	return (v) => turned(v, about, by);
}
/** `blooms` as they are: always the same faces in the same order, so a mesh is written over in place. */
export function bloomShape(
	blooms: readonly Bloom[],
	{ open, dull, flare }: BloomState,
	lean: Lean = UPRIGHT
): Geometry {
	const g = geometry();
	const L = FLOWER_LOOK;
	const lift = L.lift[0] + (L.lift[1] - L.lift[0]) * dull;
	const [petal, pale, heart] = [L.petal, L.pale, L.heart].map((paint): RGB => {
		const [r, gr, b] = blend(blend(paint, L.dull, dull), L.hot, 0.75 * flare);
		return [r * lift, gr * lift, b * lift];
	}) as [RGB, RGB, RGB];
	// A petal's angle off the way its flower faces: along it when shut, out past flat when open.
	const wide = 0.16 + 1.34 * open;
	for (const { at: stood, out: faced, size, petals, turn } of blooms) {
		const to = facing(faced, lean);
		const out = to(faced);
		const at = plus(plus(stood, faced, -STEM), out, STEM);
		const plane = squareTo(faced).map(to) as [P, P];
		for (let k = 0; k < petals; k++) {
			const across = round([0, 0, 0], plane, turn + (k / petals) * TURN, 1);
			const side = cross(out, across);
			const on = (far: number, w: number) =>
				plus(plus(at, across, Math.sin(w) * far), out, Math.cos(w) * far);
			const middle = on(size * 0.5, wide * 0.92);
			const half = size * (0.1 + 0.16 * open);
			const [l, r] = [plus(middle, side, half), plus(middle, side, -half)];
			g.tri(at, l, r, pale, NO_INK);
			g.tri(l, on(size, wide), r, petal, [true, false, true]);
		}
		// The yellow at its heart, standing up out of it.
		const base = plus(at, out, size * 0.03);
		const ring = [0, 1, 2].map((k) => round(base, plane, turn + (k / 3) * TURN, size * 0.13));
		const tip = plus(at, out, size * 0.24);
		ring.forEach((p, k) => g.tri(p, ring[(k + 1) % 3]!, tip, heart, NO_INK));
	}
	return g;
}

/** The seed pod about its own middle: round, a little tall, and all over knobs. Every face its own, for flat light. */
export function podShape(): Pick<Geometry, 'positions' | 'normals'> & { indices: number[] } {
	const [RINGS, ROUND] = [7, 10];
	const at = (i: number, k: number): P => {
		const down = (i / RINGS) * Math.PI;
		// Every other corner stands out, but for the two ends.
		const knob = i > 0 && i < RINGS && (i + k) % 2 ? 1 : 0.8;
		const r = FLOWER_LOOK.pod * knob;
		const out = outward(((k % ROUND) / ROUND) * TURN);
		return plus([0, Math.cos(down) * r * 1.12, 0], out, Math.sin(down) * r);
	};
	const g = geometry();
	for (let i = 0; i < RINGS; i++)
		for (let k = 0; k < ROUND; k++) {
			const [a, b, c, d] = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)];
			if (i) g.tri(a, c, b, FLOWER_LOOK.petal);
			if (i < RINGS - 1) g.tri(a, d, c, FLOWER_LOOK.petal);
		}
	const { positions, normals } = g;
	return { positions, normals, indices: positions.flatMap((_, i) => (i % 3 ? [] : [i / 3])) };
}
