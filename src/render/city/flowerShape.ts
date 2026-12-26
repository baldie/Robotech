// The Flowers of Life's shapes (#3227), made in code: thin green vines wound
// into upright stalks, pink star flowers that open and close, and the knobbly
// rose-pink seed pod at the heart. What each patch is and where its stalks
// stand is the core's (core/earth/flowers); here is only how it is built.
//
// Flat faces for the city's light bands, ink on a petal's own outline alone:
// inked, every side of a vine would be a black scribble across the street.
// Taste call (materials, silhouettes): a guess, not yet seen by David.
import { seeded } from '../../core/breach/random';
import { PATCH, type Patch } from '../../core/earth/flowers';
import { rgb, type RGB } from './geometry';
import { geometry, type Geometry } from './supplyView';

export const FLOWER_LOOK = {
	vine: rgb('#5f9a3c'),
	vineDark: rgb('#3f7434'),
	leaf: rgb('#7db04a'),
	/** Its pinks are brighter than the paint by `lift`: they carry to the end of a street, a house's shade over them or not. */
	lift: 1.55,
	petal: rgb('#ff4f93'),
	pale: rgb('#ffb9d2'),
	heart: rgb('#ffcf3a'),
	/** Closed and bare. */
	dull: rgb('#8f6f74'),
	/** Torn, calling. */
	hot: rgb('#ff3f9c'),
	/** A pod's middle to its knobs (m), sealed: a dull rose. */
	pod: 0.13,
	/** Flowers to a patch, and on a weak device. */
	flowers: 72,
	flowersLow: 40
} as const;

type P = readonly [number, number, number];
const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: P, b: P): P => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const unit = (a: P): P => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a: RGB, b: RGB, k: number): RGB => [
	a[0] + (b[0] - a[0]) * k,
	a[1] + (b[1] - a[1]) * k,
	a[2] + (b[2] - a[2]) * k
];
/** Two directions square to `d` and to each other. */
function around(d: P): [P, P] {
	const u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
	return [u, cross(d, u)];
}
const PLAIN = [false, false, false] as const;

/** A tube through `path`, `r` thick at its foot and thinning to its tip. */
function vine(
	g: ReturnType<typeof geometry>,
	path: readonly P[],
	r: number,
	sides: number,
	c: RGB
) {
	const rings = path.map((p, i) => {
		const d = unit(add(path[Math.min(i + 1, path.length - 1)]!, path[Math.max(i - 1, 0)]!, -1));
		const [u, v] = around(d);
		const thick = r * (1 - 0.6 * (i / (path.length - 1)));
		return Array.from({ length: sides }, (_, k) => {
			const a = (k / sides) * 2 * Math.PI;
			return add(add(p, u, Math.cos(a) * thick), v, Math.sin(a) * thick);
		});
	});
	for (let i = 1; i < rings.length; i++)
		for (let k = 0; k < sides; k++) {
			const [a, b] = [rings[i - 1]![k]!, rings[i - 1]![(k + 1) % sides]!];
			const [d, e] = [rings[i]![k]!, rings[i]![(k + 1) % sides]!];
			g.tri(a, b, e, c, PLAIN);
			g.tri(a, e, d, c, PLAIN);
		}
}

/** One flower: where it grows, which way it looks, how big (m), its petals, and its own turn. */
export interface Bloom {
	readonly at: P;
	readonly out: P;
	readonly size: number;
	readonly petals: number;
	readonly turn: number;
}

/** A patch's vines, about its middle, and where its flowers grow. */
export function patchShape(patch: Patch, low: boolean): { vines: Geometry; blooms: Bloom[] } {
	const g = geometry();
	const rnd = seeded(Math.floor(patch.seed * 2 ** 31) + 3227);
	const sides = low ? 3 : 4;
	const blooms: Bloom[] = [];
	const most = low ? FLOWER_LOOK.flowersLow : FLOWER_LOOK.flowers;
	const leaf = (at: P, out: P, size: number) => {
		const side = unit(cross(out, [0, 1, 0]));
		const tip = add(add(at, out, size), [0, 1, 0], size * 0.25);
		const mid = add(at, out, size * 0.45);
		const [l, r] = [add(mid, side, size * 0.28), add(mid, side, -size * 0.28)];
		g.tri(at, l, r, FLOWER_LOOK.vineDark, PLAIN);
		g.tri(l, tip, r, FLOWER_LOOK.leaf, PLAIN);
	};
	/** A flower facing out from the stalk at `a` round it, or three of them. */
	const bloom = (at: P, a: number, up: number, size: number) => {
		const n = rnd() < 0.3 ? 3 : 1;
		for (let k = 0; k < n && blooms.length < most; k++) {
			const b = a + (n > 1 ? (k - 1) * 0.75 : 0);
			const out = unit([Math.sin(b), up + (n > 1 && k === 1 ? 0.5 : 0), Math.cos(b)]);
			blooms.push({
				at: add(at, out, 0.14),
				out,
				size: size * (n > 1 ? 0.8 : 1),
				petals: rnd() < 0.5 ? 5 : 6,
				turn: rnd() * Math.PI
			});
		}
	};
	const each = Math.ceil(most / patch.stalks.length);
	for (const s of patch.stalks) {
		const steps = low ? 9 : 15;
		const lean = Math.atan2(s.x, s.z);
		// Three strands, wound round one another, opening a little at the top.
		for (let k = 0; k < 3; k++) {
			const from = rnd() * 2 * Math.PI;
			const turns = (1.4 + rnd()) * 2 * Math.PI;
			const tall = s.tall * (k ? 0.8 + 0.2 * rnd() : 1);
			const path = Array.from({ length: steps + 1 }, (_, i): P => {
				const f = i / steps;
				const wide = 0.15 - 0.09 * Math.sin(Math.PI * Math.min(1, f * 1.15)) + 0.05 * f;
				const a = from + turns * f;
				const over = 0.16 * f * f;
				return [
					s.x + Math.sin(a) * wide + Math.sin(lean) * over,
					tall * f - 0.05,
					s.z + Math.cos(a) * wide + Math.cos(lean) * over
				];
			});
			vine(g, path, 0.05, sides, k === 1 ? FLOWER_LOOK.vineDark : FLOWER_LOOK.vine);
			for (let i = 2; i < steps; i += low ? 3 : 2) {
				const a = rnd() * 2 * Math.PI;
				leaf(path[i]!, unit([Math.sin(a), 0.3, Math.cos(a)]), 0.16 + 0.14 * rnd());
			}
		}
		// Most of its flowers high up and facing out, one over the top of it.
		const mine = blooms.length + each;
		bloom([s.x + Math.sin(lean) * 0.16, s.tall, s.z + Math.cos(lean) * 0.16], lean, 1.6, 0.4);
		for (let k = 0; blooms.length < mine && blooms.length < most && k < each; k++) {
			const f = 0.3 + 0.68 * Math.sqrt(rnd());
			const a = lean + (rnd() - 0.5) * 4.4;
			const y = s.tall * f;
			bloom(
				[
					s.x + Math.sin(a) * 0.1 + Math.sin(lean) * 0.16 * f * f,
					y,
					s.z + Math.cos(a) * 0.1 + Math.cos(lean) * 0.16 * f * f
				],
				a,
				0.25,
				0.25 + 0.14 * rnd()
			);
		}
	}
	// The stem the pod sits on, and runners out over the ground.
	const stem = PATCH.heart - FLOWER_LOOK.pod;
	for (const k of [0, 1])
		vine(
			g,
			[0, 1, 2, 3, 4, 5].map((i): P => {
				const a = k * Math.PI + i * 1.1;
				return [Math.sin(a) * 0.07, (stem * i) / 5, Math.cos(a) * 0.07];
			}),
			0.05,
			sides,
			FLOWER_LOOK.vineDark
		);
	const runners = low ? 7 : 12;
	for (let k = 0; k < runners; k++) {
		const a = ((k + rnd() * 0.6) / runners) * 2 * Math.PI;
		const far = PATCH.spread * (0.75 + 0.25 * rnd());
		const bend = (rnd() - 0.5) * 1.1;
		const path = Array.from({ length: 7 }, (_, i): P => {
			const f = i / 6;
			const r = 0.25 + (far - 0.25) * f;
			const b = a + bend * f * f;
			return [
				Math.sin(b) * r,
				0.05 + 0.1 * Math.abs(Math.sin(f * 7 + k)) * (1 - f),
				Math.cos(b) * r
			];
		});
		vine(g, path, 0.045, sides, k % 2 ? FLOWER_LOOK.vine : FLOWER_LOOK.vineDark);
		for (let i = 1; i < 7; i += low ? 2 : 1) {
			const b = rnd() * 2 * Math.PI;
			leaf(path[i]!, unit([Math.sin(b), 0.5, Math.cos(b)]), 0.14 + 0.12 * rnd());
		}
	}
	return { vines: g, blooms };
}

/** How a patch's flowers stand: 0 to 1 each. */
export interface BloomState {
	/** Shut like a bud, to wide open. */
	readonly open: number;
	/** Pink, to the dull colour of a bare plant. */
	readonly dull: number;
	/** The plant torn and calling. */
	readonly flare: number;
}

/** `blooms` as they stand: the same faces in the same order whatever the state, so a mesh is written over in place. */
export function bloomShape(blooms: readonly Bloom[], { open, dull, flare }: BloomState): Geometry {
	const g = geometry();
	const L = FLOWER_LOOK;
	const lift = L.lift + (1.15 - L.lift) * dull;
	const tone = (c: RGB): RGB => {
		const [r, g2, b] = mix(mix(c, L.dull, dull), L.hot, 0.75 * flare);
		return [r * lift, g2 * lift, b * lift];
	};
	const [petal, pale, heart] = [tone(L.petal), tone(L.pale), tone(L.heart)];
	// From along the way it faces to flat across it, and a little past.
	const wide = 0.16 + 1.34 * open;
	for (const { at, out, size, petals, turn } of blooms) {
		const [u, v] = around(out);
		for (let k = 0; k < petals; k++) {
			const a = turn + (k / petals) * 2 * Math.PI;
			const across = add(
				[u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)],
				v,
				Math.sin(a)
			);
			const side = cross(out, across);
			const along = (r: number, w: number): P =>
				add(add(at, across, Math.sin(w) * r), out, Math.cos(w) * r);
			const mid = along(size * 0.5, wide * 0.92);
			const half = size * (0.1 + 0.16 * open);
			const [l, r] = [add(mid, side, half), add(mid, side, -half)];
			const tip = along(size, wide);
			g.tri(at, l, r, pale, PLAIN);
			g.tri(l, tip, r, petal, [true, false, true]);
		}
		// The yellow at its heart, standing up out of it.
		const top = add(at, out, size * 0.24);
		const ring = [0, 1, 2].map((k) => {
			const a = turn + (k / 3) * 2 * Math.PI;
			const w = size * 0.13;
			return add(add(add(at, out, size * 0.03), u, Math.cos(a) * w), v, Math.sin(a) * w);
		});
		for (let k = 0; k < 3; k++) g.tri(ring[k]!, ring[(k + 1) % 3]!, top, heart, PLAIN);
	}
	return g;
}

/** The seed pod about its own middle: a round thing all over knobs. */
export function podShape(): { positions: number[]; indices: number[] } {
	const rings = 7;
	const round = 10;
	const at = (i: number, k: number): P => {
		const [a, b] = [(i / rings) * Math.PI, ((k % round) / round) * 2 * Math.PI];
		const knob = i > 0 && i < rings && (i + k) % 2 ? 1 : 0.8;
		const r = FLOWER_LOOK.pod * knob;
		return [Math.sin(a) * Math.sin(b) * r, Math.cos(a) * r * 1.12, Math.sin(a) * Math.cos(b) * r];
	};
	const positions: number[] = [];
	const indices: number[] = [];
	const tri = (a: P, b: P, c: P) => {
		for (const p of [a, b, c]) {
			indices.push(positions.length / 3);
			positions.push(...p);
		}
	};
	for (let i = 0; i < rings; i++)
		for (let k = 0; k < round; k++) {
			const [a, b, c, d] = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)];
			if (i) tri(a, c, b);
			if (i < rings - 1) tri(a, d, c);
		}
	return { positions, indices };
}
