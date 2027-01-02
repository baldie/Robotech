// The stalks round an Invid hive (#4529): tall, slender, a little bent, each with a long
// pointed head, dark purple, and an oval hollow in the face of it. They stand in clumps on
// the outer slope of the crater and at its foot, where nothing else of the town's is
// (core/earth/hive keeps it clear), and never before a way in.
//
// Scenery: nothing meets them, and nothing hides behind a stem. All of them are one mesh
// and one draw. Engine-free. taste:silhouettes, taste:materials: every size and colour is a
// guess from the ticket's words, not yet seen by David.
import { seeded } from '../../core/breach/random';
import type { CityLayout } from '../../core/city/layout';
import { HIVE, type Hive } from '../../core/earth/hive';
import { landTop } from '../../core/earth/land';
import { rgb, scaleRGB, type RGB, type V3 } from './geometry';
import { geometry, type Geometry } from './supplyView';

export const STALK_LOOK = {
	stem: rgb('#57415f'),
	head: rgb('#5d3b80'),
	/** The lip of the hollow, its sides, and its floor. */
	lip: rgb('#8c68ac'),
	side: rgb('#2a1738'),
	hollow: rgb('#3c1740'),
	/** How many clumps, and how many stalks to one; then a weak device's. */
	clumps: [13, 3, 5],
	clumpsLow: [9, 2, 4],
	/** How far out of the hive's middle they stand (m): the crater's outer slope, to its foot. */
	out: [HIVE.rim.crest[1] + 1.5, HIVE.rim.outer - 1],
	/** How far across a clump is, and no stalk is nearer another than this (m). */
	clump: 9,
	apart: 2,
	/** Clear of the middle of each way in by this, to each side (m): a jet walks in by it, and its flowers grow there. */
	way: 17,
	/** ...and of every flower by this (m): room for them to grow. */
	flowers: 5.5,
	/** How tall one stands to the foot of its head (m), and how far its tip is bent over, as a share of that. */
	tall: [6.5, 13],
	bend: [0.1, 0.24],
	/** Half a stem's width at its foot and under its head (m). */
	thick: [0.3, 0.11],
	/** A head, for each metre of its stem: how long, within these (m); and half its width and its depth, as shares of that. */
	head1: 0.36,
	long: [3, 4.4],
	wide: 0.16,
	deep: 0.11
} as const;

type Rnd = () => number;
const TURN = 2 * Math.PI;
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const unit = (a: V3): V3 => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};

/** One stalk: its foot, how tall, which way it bends and how far (m), and which way its face looks (radians). */
export interface HiveStalk {
	readonly at: V3;
	readonly tall: number;
	readonly bends: number;
	readonly by: number;
	readonly looks: number;
}

type Place = Pick<CityLayout, 'land' | 'flowers'> & { readonly hive: Hive };

/** Where they stand: the same for the same hive. */
export function stalksOf(place: Place, lowPower: boolean): HiveStalk[] {
	const L = STALK_LOOK;
	const { hive, flowers = [] } = place;
	const rnd = seeded(Math.floor(Math.abs(hive.x * 53 + hive.z * 197)) + 4529);
	const between = ([from, to]: readonly [number, number]) => from + (to - from) * rnd();
	const near = flowers.filter((p) => Math.hypot(p.x - hive.x, p.z - hive.z) < HIVE.lane.to + 10);
	const [clumps, few, many] = lowPower ? L.clumpsLow : L.clumps;
	const out: HiveStalk[] = [];
	const free = (x: number, z: number) => {
		const r = Math.hypot(x - hive.x, z - hive.z);
		if (r < L.out[0] || r > L.out[1]) return false;
		const blocks = hive.gaps.some((a) => {
			const [s, c] = [Math.sin(a), Math.cos(a)];
			const [dx, dz] = [x - hive.x, z - hive.z];
			return dx * s + dz * c > 0 && Math.abs(dx * c - dz * s) < L.way;
		});
		return (
			!blocks &&
			near.every((p) => Math.hypot(p.x - x, p.z - z) >= L.flowers) &&
			out.every(({ at }) => Math.hypot(at[0] - x, at[2] - z) >= L.apart)
		);
	};
	for (let k = 0; k < clumps; k++) {
		const a = ((k + 0.7 * (rnd() - 0.5)) / clumps) * TURN;
		const r = between(L.out);
		const size = few + Math.floor(rnd() * (many - few + 1));
		const middle = [hive.x + Math.sin(a) * r, hive.z + Math.cos(a) * r] as const;
		for (let n = 0, tries = 0; n < size && tries < 24; tries++) {
			const [t, far] = [rnd() * TURN, L.clump * 0.5 * Math.sqrt(rnd())];
			const [x, z] = [middle[0] + Math.sin(t) * far, middle[1] + Math.cos(t) * far];
			if (!free(x, z)) continue;
			// The first of a clump is its tallest.
			const tall = between(L.tall) * (n ? 0.85 : 1.1);
			const away = Math.atan2(x - hive.x, z - hive.z);
			out.push({
				at: [x, landTop(place, x, z), z],
				tall,
				// Out from the hive, more or less, and never over a way in.
				bends: away + (rnd() - 0.5) * 2.2,
				by: tall * between(L.bend),
				looks: away + (rnd() - 0.5) * 2.4
			});
			n++;
		}
	}
	return out;
}

type Paint = ReturnType<typeof geometry>;
type Ring = readonly V3[];

/**
 * A skin over `rings`, each as many corners as the last and anticlockwise about the way they
 * go: lit as round, in a tone to each strip between two. `inked`: the rings with a line along them.
 */
function skin(g: Paint, rings: readonly Ring[], tones: readonly RGB[], inked: readonly number[]) {
	const n = rings[0]!.length;
	const normals = rings.map((ring) => ring.map((): V3 => [0, 0, 0]));
	const strips = rings.slice(1).map((next, i) => ({ i, ring: rings[i]!, next }));
	for (const { i, ring, next } of strips)
		for (let k = 0; k < n; k++) {
			const j = (k + 1) % n;
			const out = cross(plus(next[j]!, ring[k]!, -1), plus(next[k]!, ring[j]!, -1));
			for (const [r, c] of [
				[i, k],
				[i, j],
				[i + 1, k],
				[i + 1, j]
			] as const)
				normals[r]![c] = plus(normals[r]![c]!, out);
		}
	// A ring drawn in to a point is one corner, with one way to face.
	rings.forEach((ring, i) => {
		if (Math.hypot(...plus(ring[0]!, ring[1]!, -1)) > 1e-6) return;
		const all = normals[i]!.reduce((a, b) => plus(a, b));
		normals[i]!.fill(all);
	});
	const corner = (i: number, k: number) => ({ p: rings[i]![k]!, out: unit(normals[i]![k]!) });
	type Corner = ReturnType<typeof corner>;
	const face = (a: Corner, b: Corner, c: Corner, tone: RGB, ink: boolean, over: boolean) => {
		if (Math.hypot(...cross(plus(b.p, a.p, -1), plus(c.p, a.p, -1))) < 1e-7) return;
		const start = g.normals.length;
		g.tri(a.p, b.p, c.p, tone, over ? [ink, false, false] : [false, false, ink]);
		[a, b, c].forEach(({ out }, v) => out.forEach((u, d) => (g.normals[start + v * 3 + d] = u)));
	};
	for (const { i } of strips)
		for (let k = 0; k < n; k++) {
			const j = (k + 1) % n;
			const [a, b, c, d] = [corner(i, k), corner(i, j), corner(i + 1, j), corner(i + 1, k)];
			face(a, b, c, tones[i]!, inked.includes(i), false);
			face(d, a, c, tones[i]!, false, false);
		}
}

/** One stalk, in `sides` round its stem and `round` round its head. */
function grow(g: Paint, s: HiveStalk, rnd: Rnd, sides: number, steps: number, round: number): void {
	const L = STALK_LOOK;
	const shade = 0.88 + 0.24 * rnd();
	const way: V3 = [Math.sin(s.bends), 0, Math.cos(s.bends)];
	const aside: V3 = [way[2], 0, -way[0]];
	const sways = (rnd() - 0.5) * 0.06 * s.tall;
	// Bent over further the higher up, with a slight swing to one side on the way.
	const on = (f: number): V3 =>
		plus(
			plus(plus(s.at, [0, 1, 0], s.tall * f - 0.5 * (1 - f)), way, s.by * f * f),
			aside,
			sways * Math.sin(Math.PI * f)
		);
	const along = (f: number) => unit(plus(on(f + 0.02), on(f - 0.02), -1));
	const rings = Array.from({ length: steps + 1 }, (_, i): Ring => {
		const f = i / steps;
		const up = along(f);
		const e1 = unit(cross(aside, up));
		const e2 = cross(up, e1);
		// Swollen at its root.
		const r = L.thick[1] + (L.thick[0] - L.thick[1]) * (1 - f) + 0.3 * Math.max(0, 1 - 7 * f);
		return Array.from({ length: sides }, (_, k) => {
			const a = (k / sides) * TURN;
			return plus(plus(on(f), e1, Math.cos(a) * r), e2, Math.sin(a) * r);
		});
	});
	skin(g, rings, Array<RGB>(steps).fill(scaleRGB(L.stem, shade)), []);

	// The head goes on the way its stem was going, and looks out to one side.
	const up = along(1);
	const looks: V3 = [Math.sin(s.looks), 0, Math.cos(s.looks)];
	const face = unit(plus(looks, up, -dot(looks, up)));
	const side = cross(face, up);
	const long = Math.min(L.long[1], Math.max(L.long[0], s.tall * L.head1));
	const [wide, deep] = [long * L.wide, long * L.deep];
	const at = plus(on(1), up, long * 0.4 - 0.15);
	/** A ring about its face: `across` and `over` each corner, `out` of the face (m). */
	const ring = (of: (a: number) => readonly [number, number], out: number): Ring =>
		Array.from({ length: round }, (_, k) => {
			const [across, over] = of((k / round) * TURN);
			return plus(plus(plus(at, side, across), up, over), face, out);
		});
	/** Its outline, `k` of it: a point at each end, the upper one drawn out, widest under the middle. */
	const blade = (k: number) => (a: number) => {
		const [c, v] = [Math.cos(a), Math.sin(a)];
		const half = Math.sign(c) * c * c * (1 - 0.3 * v);
		return [half * wide * k, v * long * (v > 0 ? 0.6 : 0.4) * k] as const;
	};
	const oval = (k: number) => (a: number) =>
		[Math.cos(a) * wide * 0.56 * k, Math.sin(a) * long * 0.22 * k - long * 0.02] as const;
	const skinned = scaleRGB(L.head, shade);
	skin(
		g,
		[
			ring(blade(0), -deep * 1.15),
			ring(blade(0.55), -deep * 0.9),
			ring(blade(1), 0),
			ring(oval(1.18), deep)
		],
		[skinned, skinned, skinned],
		[]
	);
	skin(g, [ring(oval(1.18), deep), ring(oval(1), deep * 1.05)], [scaleRGB(L.lip, shade)], [0]);
	skin(g, [ring(oval(1), deep * 1.05), ring(oval(0.84), -deep * 0.1)], [L.side], [0]);
	skin(g, [ring(oval(0.84), -deep * 0.1), ring(oval(0), -deep * 0.35)], [L.hollow], []);
}

/** All of `place`'s stalks. */
export function stalksShape(place: Place, lowPower: boolean): Geometry {
	const g = geometry();
	const rnd = seeded(Math.floor(Math.abs(place.hive.x * 29 + place.hive.z * 83)) + 4529);
	const [sides, steps, round] = lowPower ? [4, 5, 10] : [5, 5, 12];
	for (const s of stalksOf(place, lowPower)) grow(g, s, rnd, sides, steps, round);
	return g;
}
