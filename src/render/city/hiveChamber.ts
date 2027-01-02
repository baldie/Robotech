// The inside of the Invid hive (#4367): its one chamber, grown and not built. From David's
// nine pictures of hives in the show (Canon.md, "Inside a hive"): a web of ribs with light
// behind the skin between them, hot pink low down and deep blue overhead; blue sparks where
// the ribs meet; thick trunks up the wall; pods round its foot (./hivePods); comb-faced eyes in heavy lids
// by the ways out; a floor of glowing pools; and the core, a dark globe in a nest of orange
// eggs, hung in the crown.
//
// It is looks alone. Every corner lies on the chamber's own solid (core/earth/hive), within a
// hand's breadth, so what you see is what stops you; only the core and the skin go further,
// and those go back into the wall, never out of it.
//
// To be read in a fight, two colours are kept for what matters: amber low down is protoculture
// and nothing else, and cyan marks a way out.
//
// It makes its own light, so its shader asks no shadow map and is cheaper a pixel than the
// stand-in's was. One draw for the wall and one for the floor. Engine-free but for its
// material. taste:materials, taste:silhouettes, taste:colour-lighting: every colour and number
// is a guess, not yet seen by David.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import { HIVE, wallAt, type Hive } from '../../core/earth/hive';
import type { Pod } from '../../core/earth/hivePods';
import { rgb, scaleRGB, type RGB, type V3 } from './geometry';
import { HAZE_GLSL, HAZE_UNIFORMS, setHaze } from './haze';
import { podHole } from './hivePods';
import { clipped, LIP_IN, stepsOf, waysOf } from './hiveWays';
import type { CityLook } from './looks';

export const CHAMBER_LOOK = {
	/** The skin between its ribs, lit from behind: foot to crown, and how much of that light there is. */
	skin: [rgb('#c81c64'), rgb('#96208c'), rgb('#4a2ab4'), rgb('#2238c8')],
	skinLight: 1.2,
	/** Its ribs, its trunks and their grooves, and the dark line round each patch of skin. */
	rib: rgb('#5a3a8c'),
	trunk: rgb('#9a72c8'),
	line: rgb('#0c0616'),
	/** The sparks where ribs meet, and the pearls in the skin. */
	spark: rgb('#48b8ff'),
	pearl: rgb('#c8f0e0'),
	/** The eyes by the ways out: their lids, and the comb in them. Nothing else in here is cyan. */
	lid: rgb('#6352ac'),
	comb: rgb('#28c8d8'),
	/** The core overhead: its eggs, its globe, and the lights on it. */
	egg: rgb('#ff8a3c'),
	globe: rgb('#1c0e18'),
	lights: [rgb('#ffb060'), rgb('#ffe8d0'), rgb('#ff5a78'), rgb('#60d8e0')],
	/** The floor, and its pools. */
	floor: rgb('#3c2468'),
	pool: rgb('#b81a70'),
	poolLight: 1.05
} as const;

/** The wall stops this far short of a way in (m), under its lip: on the very edge, it would show through. */
const CLEAR = 0.12;

/** Sizes, as seen from the middle of its floor: about 40 m to the radian. */
const SHAPE = {
	/** It is taller than wide by this, all of it. */
	tall: 0.7,
	/** From one patch of skin to the next, at the foot and at the crown. */
	apart: [0.145, 0.21],
	/** How thick a rib is, by half, and a trunk; the trunks stand this many round it, in tiers that begin this high (radians). */
	rib: 0.0085,
	trunk: 0.026,
	trunks: 9,
	tiers: [0.6, 1.02],
	/** The core's reach, an eye's by each way in with how far aside and how high it is (m). */
	core: 0.2,
	eyes: [
		{ gap: 0, aside: 14.6, up: 6.6, r: 0.066 },
		{ gap: 1, aside: 4.9, up: 3.2, r: 0.032 }
	],
	/** A pod's (#4502, ./hivePods): its reach across, and how far off it the next patch's middle is, as a share of that. */
	pods: { r: 0.075, clear: 2.2 },
	/** From the middle of one pool on the floor to the next (m). */
	pools: 6.8
} as const;

/** What a chamber is drawn of: each corner's place, way, colour and own light. Three corners a triangle. */
export interface Lit {
	readonly positions: number[];
	readonly normals: number[];
	/** Red, green, blue, and how much of it is light of its own. */
	readonly colors: number[];
}
interface Corner {
	readonly p: V3;
	readonly n: V3;
	readonly c: readonly [number, number, number, number];
}
type Flat = readonly [number, number];
/** One patch's edge, and whose patch is past it (-1: the floor). */
interface Edge {
	readonly p: V3;
	readonly past: number;
}

const lerp = <T extends readonly number[]>(a: T, b: T, k: number): T =>
	(a.length === 2
		? [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k]
		: a.length === 3
			? [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k, a[2]! + (b[2]! - a[2]!) * k]
			: a.map((v, i) => v + (b[i]! - v) * k)) as unknown as T;
const mixed = (a: Corner, b: Corner, k: number): Corner => ({
	p: lerp(a.p, b.p, k),
	n: lerp(a.n, b.n, k),
	c: lerp(a.c, b.c, k)
});
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
	const l = Math.sqrt(dot(a, a)) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
/** 0 to 1 by `keys`, the same whoever asks. */
function chance(...keys: readonly number[]): number {
	let h = 2166136261;
	for (const k of keys) h = Math.imul(h ^ (k + 1013), 16777619);
	h = Math.imul(h ^ (h >>> 15), 2246822519);
	return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}
/** `stops` at `k`, 0 to 1. */
function along(stops: readonly RGB[], k: number): RGB {
	const at = Math.min(0.9999, Math.max(0, k)) * (stops.length - 1);
	return lerp(stops[Math.floor(at)]!, stops[Math.floor(at) + 1]!, at % 1);
}

function builder() {
	const g: Lit = { positions: [], normals: [], colors: [] };
	return {
		g,
		ring(ring: readonly Corner[]) {
			for (let i = 1; i + 1 < ring.length; i++)
				for (let k = 0; k < 3; k++) {
					const { p, n, c } = ring[k ? i + k - 1 : 0]!;
					g.positions.push(p[0], p[1], p[2]);
					g.normals.push(n[0], n[1], n[2]);
					g.colors.push(c[0], c[1], c[2], c[3]);
				}
		}
	};
}
const paint = (c: RGB, light = 0): Corner['c'] => [c[0], c[1], c[2], light];

type Kind = 'skin' | 'pod' | 'eye' | 'core';
interface Site {
	readonly at: V3;
	readonly kind: Kind;
	/** How far off any other is at the least, for one with a shape of its own; and that shape's reach. */
	readonly clear: number;
	readonly r: number;
	readonly pod?: Pod;
}

/** From the middle of the floor: `a` round, and as high up the wall as `up` is at `out` (m). In the sphere the patches are laid out on. */
const toward = (a: number, up: number, out: number): V3 =>
	unit([Math.sin(a), (up / out) * SHAPE.tall, Math.cos(a)]);

/** ...and a spot on the wall, as that sphere has it. */
const seenAt = (hive: Hive, [x, y, z]: V3): V3 => {
	const d = unit([x - hive.x, y, z - hive.z]);
	return unit([d[0], d[1] * SHAPE.tall, d[2]]);
};

/** Where each patch of the wall has its middle. */
function sitesOf(hive: Hive, rnd: () => number): Site[] {
	const sites: Site[] = [{ at: [0, 1, 0], kind: 'core', clear: 2 * SHAPE.core, r: SHAPE.core }];
	const reach = HIVE.dome.half - HIVE.shell.wall - 1.5;
	for (const { gap, aside, up, r } of SHAPE.eyes)
		for (const side of [-1, 1])
			sites.push({
				at: toward(hive.gaps[gap]! + (side * aside) / reach, up, reach),
				kind: 'eye',
				clear: 2 * r,
				r
			});
	const far = (at: V3, from: number, extra = 0) =>
		sites.every((s) => {
			// Both are on the one sphere: how far apart is the angle between them.
			const d = s.clear ? s.clear + extra : from;
			return 2 - 2 * dot(at, s.at) >= d * d;
		});
	const { r, clear } = SHAPE.pods;
	for (const pod of hive.pods) {
		const at = seenAt(hive, [pod.at.x, pod.at.y, pod.at.z]);
		sites.push({ at, kind: 'pod', clear: clear * r, r, pod });
	}
	for (let k = 0; k < 4000; k++) {
		const y = rnd();
		const a = rnd() * 2 * Math.PI;
		const flat = Math.sqrt(1 - y * y);
		const at: V3 = [Math.sin(a) * flat, y, Math.cos(a) * flat];
		const from = SHAPE.apart[0] + (SHAPE.apart[1] - SHAPE.apart[0]) * y;
		if (far(at, from)) sites.push({ at, kind: 'skin', clear: 0, r: 0 });
	}
	return sites;
}

/** Where `ring`, about the middle, is met the way `d` looks from there. */
function onRing(ring: readonly Flat[], d: Flat): Flat {
	for (let k = 0; k < ring.length; k++) {
		const [p, q] = [ring[k]!, ring[(k + 1) % ring.length]!];
		const [a, b] = [d[0] * p[1] - d[1] * p[0], d[0] * q[1] - d[1] * q[0]];
		if (a * b > 0 || a === b) continue;
		const at = lerp(p, q, a / (a - b));
		if (at[0] * d[0] + at[1] * d[1] > 0) return at;
	}
	return d;
}

/** What is nearer `i` of `sites` than any other, over the floor: on the flat that touches the sphere at it. */
function patchOf(sites: readonly Site[], i: number, t: V3, b: V3): Edge[] {
	const s = sites[i]!.at;
	const big = 0.75;
	let ring: Edge[] = [
		[-big, -big],
		[big, -big],
		[big, big],
		[-big, big]
	].map(([x, y]) => ({
		p: [0, 1, 2].map((k) => s[k]! + t[k]! * x! + b[k]! * y!) as unknown as V3,
		past: -2
	}));
	const cut = (m: V3, past: number) => {
		if (ring.every((e) => dot(m, e.p) <= 0)) return;
		const out: Edge[] = [];
		ring.forEach((e, k) => {
			const f = ring[(k + 1) % ring.length]!;
			const [x, y] = [dot(m, e.p), dot(m, f.p)];
			const at = () => lerp(e.p, f.p, x / (x - y));
			if (x <= 0) out.push(e);
			if (x <= 0 && y > 0) out.push({ p: at(), past });
			if (x > 0 && y <= 0) out.push({ p: at(), past: e.past });
		});
		ring = out;
	};
	sites.forEach(({ at }, j) => {
		if (j === i || dot(at, s) < 0.6) return;
		cut([at[0] - s[0], at[1] - s[1], at[2] - s[2]], j);
	});
	cut([0, -1, 0], -1);
	return ring.filter((e, k) => {
		const f = ring[(k + 1) % ring.length]!;
		return Math.hypot(e.p[0] - f.p[0], e.p[1] - f.p[1], e.p[2] - f.p[2]) > 1e-6;
	});
}

/** The chamber's wall from within, its crown and its core with it. */
function wallShape(hive: Hive): Lit {
	const L = CHAMBER_LOOK;
	const out = builder();
	const rnd = seeded(Math.floor(Math.abs(hive.x * 53 + hive.z * 19)) + 4367);
	const sites = sitesOf(hive, rnd);
	const { center, cuts = [] } = hive.chamber;
	const from: V3 = [hive.x - center.x, -center.y, hive.z - center.z];
	const top = center.y + hive.chamber.half.y;
	const planes = cuts.map(({ normal: n, offset }) => {
		const m: V3 = [n.x, n.y, n.z];
		return { m, left: offset - dot(m, from) };
	});
	/** On the wall the way `q` is, `by` further out (m), or in toward you if less than 0. */
	const on = (q: V3, by: number): { p: V3; d: V3 } => {
		const d = unit([q[0], q[1] / SHAPE.tall, q[2]]);
		let far = Infinity;
		for (const { m, left } of planes) {
			const k = dot(m, d);
			if (k > 1e-6) far = Math.min(far, left / k);
		}
		const r = far + by;
		return { p: [hive.x + d[0] * r, Math.max(0, d[1] * r), hive.z + d[2] * r], d };
	};
	const ways = waysOf(hive);
	const near = HIVE.doors.map(({ outline }) => Math.max(...outline.map(([, y]) => y)) + 0.1);
	/** Drawn, less what is in a way in. */
	const face = (ring: readonly Corner[]) => {
		const k = ways.findIndex(
			({ sides, before }, w) =>
				before(ring[0]!.p) &&
				ring.some(({ p }) => p[1] < near[w]!) &&
				!sides.some((side) => ring.every(({ p }) => side(p) >= CLEAR))
		);
		if (k < 0) return out.ring(ring);
		const { sides } = ways[k]!;
		sides.forEach((side, i) => {
			let part = clipped(ring, ({ p }) => CLEAR - side(p), mixed);
			for (const o of sides.slice(0, i)) part = clipped(part, ({ p }) => o(p) - CLEAR, mixed);
			out.ring(part);
		});
	};
	/** Which trunks a patch is between: a rib that parts two such is a trunk. */
	const begins = hive.turn - Math.PI / SHAPE.trunks;
	const part = ({ at }: Site) => {
		const up = Math.asin(at[1]);
		const tier = SHAPE.tiers.filter((t) => up > t).length;
		const a = Math.atan2(at[0], at[2]) - begins + tier * 0.35 + 0.1 * Math.sin(up * 7);
		const many = SHAPE.trunks - 2 * tier;
		return tier * 100 + Math.floor(((a / (2 * Math.PI) + 2) % 1) * many);
	};
	const parts = sites.map(part);

	sites.forEach((site, i) => {
		const s = site.at;
		const t = unit(Math.abs(s[1]) > 0.999 ? [1, 0, 0] : cross([0, 1, 0], s));
		const b = cross(s, t);
		const ring = patchOf(sites, i, t, b);
		const n = ring.length;
		if (n < 3) return;
		/** On the flat of the patch: across and up from its middle. */
		const flat = (p: V3): Flat => [dot(p, t), dot(p, b)];
		const spot = ([x, y]: Flat): V3 => [
			s[0] + t[0] * x + b[0] * y,
			s[1] + t[1] * x + b[1] * y,
			s[2] + t[2] * x + b[2] * y
		];
		/** A corner at `q`, looking in, and leaning `lean` of the way off to where `q` is from the middle. */
		const corner = (q: Flat, by: number, c: Corner['c'], lean = 0): Corner => {
			const { p, d } = on(spot(q), by);
			const l = Math.hypot(...q) || 1;
			const [x, y] = [(-q[0] / l) * lean, (-q[1] / l) * lean];
			const w: V3 = [
				-d[0] + t[0] * x + b[0] * y,
				-d[1] + t[1] * x + b[1] * y,
				-d[2] + t[2] * x + b[2] * y
			];
			return { p, n: unit(w), c };
		};
		const disc = (
			at: Flat,
			rx: number,
			ry: number,
			many: number,
			by: number,
			mid: Corner['c'],
			rim: Corner['c']
		) => {
			const edge = Array.from({ length: many }, (_, k): Flat => {
				const a = (k / many) * 2 * Math.PI;
				return [at[0] + Math.cos(a) * rx, at[1] + Math.sin(a) * ry];
			});
			const c = corner(at, by, mid);
			edge.forEach((e, k) => face([c, corner(e, by, rim), corner(edge[(k + 1) % many]!, by, rim)]));
		};
		const points = ring.map((e) => flat(e.p));
		const between = (k: number, v: number): Flat => lerp(points[k]!, points[(k + 1) % n]!, v);
		const thick = ring.map((e) => e.past >= 0 && parts[e.past] !== parts[i]);
		const sparks = (k: number) => {
			const [past, before] = [ring[k]!.past, ring[(k + n - 1) % n]!.past];
			if (past < 0 || before < 0) return false;
			const [x, y, z] = [i, past, before].sort((p, q) => p - q);
			return chance(x!, y!, z!) < 0.28;
		};
		const tone = (k: number) => (thick[k] ? L.trunk : L.rib);
		const own = site.kind !== 'skin';
		const around = 20;
		/** How much nearer the middle the edge's inner side is, as a share. */
		const share = ring.map((e, k) => {
			const [p, q] = [points[k]!, points[(k + 1) % n]!];
			const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
			const off = Math.abs(p[0] * q[1] - p[1] * q[0]) / l;
			const wide = thick[k] ? SHAPE.trunk : SHAPE.rib * (0.7 + 0.8 * chance(i, e.past, 5));
			return Math.min(0.5, wide / Math.max(off, 1e-4));
		});
		const shrunk = (q: Flat, k: number): Flat => [q[0] * k, q[1] * k];
		/** Where the ribs end under a pod's rim. */
		const hole =
			site.pod &&
			podHole(site.pod).map((p): Flat => {
				const d = seenAt(hive, p);
				const k = 1 / dot(d, s);
				return [dot(d, t) * k, dot(d, b) * k];
			});
		const round = (q: Flat): Flat => {
			const l = Math.hypot(...q) || 1;
			if (hole) return onRing(hole, [q[0] / l, q[1] / l]);
			return [(q[0] / l) * site.r, (q[1] / l) * site.r];
		};
		const up = on(s, 0).p[1] / top;
		const hue = along(L.skin, up + 0.16 * (chance(i, 3) - 0.5));
		const bright = L.skinLight * (0.42 + 0.58 * chance(i, 4));
		const inside: Flat[] = [];
		// A shape of its own is round, whatever its patch is.
		for (let k = 0; own && k < around; k++) {
			const a = ((k + 0.5) / around) * 2 * Math.PI;
			inside.push([Math.cos(a) * site.r, Math.sin(a) * site.r]);
		}
		// The ribs: round over from the crest, which the next patch's half meets, down to the skin.
		for (let k = 0; k < n; k++) {
			const before = (k + n - 1) % n;
			const crest = (q: Flat, w: number) => corner(q, thick[w] ? -0.2 : -0.12, paint(tone(w)), 0);
			const inner = (q: Flat, w: number, dark = 1) => {
				// Tucked behind the edge of a shape of its own.
				const at = own ? shrunk(round(q), hole ? 1 : 0.93) : shrunk(q, 1 - share[w]!);
				return {
					at,
					v: corner(
						at,
						own ? 0.04 : -0.02,
						paint(lerp(scaleRGB(tone(w), 0.5 * dark), hue, own ? 0 : 0.22), 0),
						0.9
					)
				};
			};
			const v = corner(points[k]!, -0.15, paint(lerp(tone(k), tone(before), 0.5)));
			const [p, q] = [between(before, 0.75), between(k, 0.25)];
			const [pi, qi] = [inner(p, before), inner(q, k)];
			face([crest(p, before), v, crest(q, k)]);
			face([crest(p, before), crest(q, k), qi.v, pi.v]);
			if (!own) inside.push(pi.at, qi.at);
			// A trunk is ringed like a windpipe.
			const steps = thick[k] ? 5 : 1;
			for (let j = 0; j < steps; j++) {
				const dim = j % 2 ? 0.6 : 1;
				const [g, h] = [
					between(k, 0.25 + (0.5 * j) / steps),
					between(k, 0.25 + (0.5 * (j + 1)) / steps)
				];
				const [x, y, z, w] = [crest(g, k), crest(h, k), inner(h, k, dim).v, inner(g, k, dim).v];
				const dimmed = (c: Corner): Corner => ({
					...c,
					c: [c.c[0] * dim, c.c[1] * dim, c.c[2] * dim, 0]
				});
				face([dimmed(x), dimmed(y), z, w]);
			}
			// The sparks: a star of light where three ribs meet, run out along each.
			if (sparks(k) && i < ring[before]!.past && i < ring[k]!.past)
				disc(points[k]!, 0.004, 0.004, 5, -0.27, paint([0.85, 1, 1], 1.3), paint(L.spark, 1));
			const next = (k + 1) % n;
			if (i < ring[k]!.past)
				for (const [e, f, lit] of [
					[points[k]!, between(k, 0.34), sparks(k)],
					[points[next]!, between(k, 0.66), sparks(next)]
				] as const) {
					if (!lit) continue;
					const l = Math.hypot(f[0] - e[0], f[1] - e[1]) || 1;
					const [x, y] = [(-(f[1] - e[1]) / l) * 0.002, ((f[0] - e[0]) / l) * 0.002];
					face([
						corner([e[0] + x, e[1] + y], -0.25, paint(L.spark, 1)),
						corner([e[0] - x, e[1] - y], -0.25, paint(L.spark, 1)),
						corner(f, -0.25, paint(L.spark, 0.25))
					]);
				}
		}
		/** A band from one share of `inside` to the next. */
		const band = (
			k0: number,
			k1: number,
			by0: number,
			by1: number,
			c0: (k: number) => Corner['c'],
			c1: (k: number) => Corner['c'],
			lean = 0
		) =>
			inside.forEach((q, k) => {
				const r = inside[(k + 1) % inside.length]!;
				face([
					corner(shrunk(q, k0), by0, c0(k), lean),
					corner(shrunk(r, k0), by0, c0(k), lean),
					corner(shrunk(r, k1), by1, c1(k), lean),
					corner(shrunk(q, k1), by1, c1(k), lean)
				]);
			});
		const fan = (k: number, by: number, mid: Flat, c: Corner['c'], rim: (q: Flat) => Corner['c']) =>
			inside.forEach((q, j) => {
				const r = inside[(j + 1) % inside.length]!;
				const [e, f] = [shrunk(q, k), shrunk(r, k)];
				face([corner(mid, by, c), corner(e, by, rim(e)), corner(f, by, rim(f))]);
			});
		const all =
			(c: RGB, light = 0) =>
			() =>
				paint(c, light);

		if (site.kind === 'skin') {
			band(1.05, 0.95, 0.1, 0.25, all(L.line), all(L.line));
			const edge = scaleRGB(hue, bright * 0.5);
			const size = Math.max(...inside.map((q) => Math.hypot(...q)));
			const mid: Flat = [size * 0.25 * (chance(i, 6) - 0.5), size * 0.3 * (chance(i, 7) - 0.2)];
			fan(0.95, 0.25, mid, paint(scaleRGB(hue, bright * 1.15), 1), () => paint(edge, 1));
			if (up > 0.3 && chance(i, 8) < 0.17) {
				disc(
					[mid[0] + 0.0015, mid[1] - 0.005],
					0.006,
					0.007,
					7,
					0.2,
					paint(scaleRGB(hue, bright * 0.25), 1),
					paint(scaleRGB(hue, bright * 0.25), 1)
				);
				disc(mid, 0.005, 0.0085, 8, 0.12, paint([1, 1, 0.95], 1), paint(scaleRGB(L.pearl, 0.7), 1));
			}
		} else if (site.kind === 'pod') {
			// The rest of it is ./hivePods'.
			return;
		} else if (site.kind === 'eye') {
			const lid = (k: number) => paint(scaleRGB(L.lid, k % 2 ? 0.82 : 1), 0.25);
			band(1, 0.96, -0.02, -0.06, all(L.line), all(L.line));
			band(
				0.96,
				0.84,
				-0.06,
				-0.25,
				(k) => lid(k),
				(k) => lid(k),
				-0.7
			);
			band(
				0.84,
				0.7,
				-0.25,
				-0.02,
				(k) => lid(k),
				(k) => paint(scaleRGB(L.lid, k % 2 ? 0.34 : 0.42)),
				0.8
			);
			band(0.7, 0.35, 0.12, 0.45, all(L.line), all(L.line));
			fan(0.35, 0.45, [0, 0], paint(L.line), all(L.line));
			const h = 0.115 * site.r;
			for (let row = -5; row <= 5; row++)
				for (let col = -5; col <= 5; col++) {
					const at: Flat = [(col + (row % 2 ? 0.5 : 0)) * h * 1.84, row * h * 1.6];
					const off = Math.hypot(...at);
					if (off + h * 0.9 > 0.7 * site.r) continue;
					const c = scaleRGB(L.comb, 1 - 0.5 * (off / site.r));
					const hex = Array.from({ length: 6 }, (_, k) => {
						const a = ((k + 0.5) / 6) * 2 * Math.PI;
						return corner(
							[at[0] + Math.cos(a) * h * 0.88, at[1] + Math.sin(a) * h * 0.88],
							0.08,
							paint(c, 1)
						);
					});
					face(hex);
				}
		} else {
			const lid = (k: number) => paint(scaleRGB(L.trunk, k % 2 ? 0.7 : 1));
			band(
				1,
				0.93,
				-0.02,
				-0.25,
				(k) => lid(k),
				(k) => lid(k),
				-0.5
			);
			band(0.93, 0.84, -0.25, 0, (k) => lid(k), all(L.line), 0.8);
			band(0.89, 0.5, 0.12, 0.7, all(scaleRGB(L.egg, 0.16), 1), all(scaleRGB(L.egg, 0.6), 1));
			// Its eggs, in two rings, the inner one brighter for being nearer the globe.
			for (const [many, r, size, light] of [
				[22, 0.75, 0.088, 0.55],
				[17, 0.62, 0.1, 0.95]
			] as const)
				for (let k = 0; k < many; k++) {
					const a = ((k + 0.5 * chance(many, k)) / many) * 2 * Math.PI;
					disc(
						[Math.cos(a) * r * site.r, Math.sin(a) * r * site.r],
						size * site.r,
						size * site.r,
						8,
						r > 0.7 ? 0.2 : 0.35,
						paint(scaleRGB(L.egg, light), 1),
						paint(scaleRGB(L.egg, light * 0.4), 1)
					);
				}
			// The globe, its under side no lower than the crown itself.
			const deep = (k: number) => 0.02 + 1.6 * k * k;
			band(0.55, 0.5, deep(0.55), deep(0.5), all(L.egg, 0.9), all(scaleRGB(L.egg, 0.3), 0.9));
			band(0.5, 0.25, deep(0.5), deep(0.25), all(L.globe, 0.5), all(L.globe, 0.5));
			fan(0.25, deep(0.25), [0, 0], paint(L.globe, 0.5), all(L.globe, 0.5));
			for (let k = 0; k < 34; k++) {
				const a = chance(k, 21) * 2 * Math.PI;
				const r = Math.sqrt(0.02 + 0.98 * chance(k, 22)) * 0.45;
				const at: Flat = [Math.cos(a) * r * site.r, Math.sin(a) * r * site.r];
				const [w, h] = [0.03 * site.r * (0.5 + chance(k, 23)), 0.009 * site.r];
				const c = paint(L.lights[Math.floor(chance(k, 24) * L.lights.length)]!, 1.1);
				const q = (x: number, y: number) => corner([at[0] + x, at[1] + y], deep(r) - 0.12, c);
				face([q(-w, -h), q(w, -h), q(w, h), q(-w, h)]);
			}
		}
	});

	// A lip round each way in, ringed as the trunks are, and its edge turned in to the way's sides.
	HIVE.doors.forEach(({ gap, outline }, w) => {
		const a = hive.gaps[gap]!;
		const [sin, cos] = [Math.sin(a), Math.cos(a)];
		const wide = w ? 0.55 : 1.5;
		const mid = Math.max(...outline.map(([, y]) => y)) / 2;
		const at = ([u, y]: Flat, by: number): V3 => {
			const r = wallAt(hive.chamber, hive, a, u, Math.max(0, y)) + by;
			return [hive.x + sin * r + cos * u, Math.max(0, y), hive.z + cos * r - sin * u];
		};
		const steps = stepsOf(outline);
		const grown = ([u, y]: Flat, by: number): Flat => {
			const half = outline.at(-1)![0];
			return [u * (1 + by / half), y * (1 + by / (2 * mid))];
		};
		steps.slice(1).forEach((q, i) => {
			const p = steps[i]!;
			const c = scaleRGB(CHAMBER_LOOK.trunk, 0.78 + 0.3 * chance(i, 41));
			const off = unit([cos * (p[0] + q[0]), p[1] + q[1] - 2 * mid, -sin * (p[0] + q[0])]);
			const v = (e: Flat, by: number, lean: number, shade: number): Corner => ({
				p: at(e, by),
				n: unit([-sin + off[0] * lean, off[1] * lean, -cos + off[2] * lean]),
				c: paint(scaleRGB(c, shade), 0.1)
			});
			const row = (e: Flat) => [
				v(e, LIP_IN, -1.5, 0.5),
				v(e, -0.28, -0.8, 1),
				v(grown(e, wide * 0.45), -0.26, 0, 1.1),
				v(grown(e, wide), -0.05, 0.9, 0.45)
			];
			const [x, y] = [row(p), row(q)];
			for (let k = 0; k < 3; k++) out.ring([x[k]!, y[k]!, y[k + 1]!, x[k + 1]!]);
		});
	});
	return out.g;
}

/** How many spots round it the floor within and the floor without share. */
export const SILL = 72;
/** Where the chamber's floor ends and the crater's begins, off the middle: in the thick of the wall. */
export const sillOf = (hive: Hive): Flat[] =>
	Array.from({ length: SILL }, (_, k) => {
		const a = (k / SILL) * 2 * Math.PI;
		const r = wallAt(hive.chamber, hive, a, 0, 0) + HIVE.shell.wall / 2;
		return [Math.sin(a) * r, Math.cos(a) * r];
	});

/** Its floor, one skin with pools of light in it, flat to walk on. It ends where the crater's begins. */
function floorShape(hive: Hive): Lit {
	const L = CHAMBER_LOOK;
	const out = builder();
	const rnd = seeded(Math.floor(Math.abs(hive.x * 17 + hive.z * 101)) + 4367);
	const sides = SILL;
	const far = HIVE.dome.half + 2;
	const ends = sillOf(hive);
	const gap = SHAPE.pools;
	const sites: Flat[] = [];
	const rows = Math.ceil(far / (gap * 0.87)) + 1;
	for (let row = -rows; row <= rows; row++)
		for (let col = -rows; col <= rows; col++) {
			const at: Flat = [
				(col + (row % 2 ? 0.5 : 0) + 0.5 * (rnd() - 0.5)) * gap,
				(row * 0.87 + 0.5 * (rnd() - 0.5)) * gap
			];
			if (Math.hypot(...at) < far) sites.push(at);
		}
	const corner = ([x, z]: Flat, c: Corner['c']): Corner => ({
		p: [hive.x + x, 0.02, hive.z + z],
		n: [0, 1, 0],
		c
	});
	sites.forEach((s, i) => {
		const r = 2.5 * gap;
		let ring: Flat[] = [
			[s[0] - r, s[1] - r],
			[s[0] + r, s[1] - r],
			[s[0] + r, s[1] + r],
			[s[0] - r, s[1] + r]
		];
		const mix = (a: Flat, b: Flat, k: number) => lerp(a, b, k);
		for (const o of sites) {
			const [x, z] = [o[0] - s[0], o[1] - s[1]];
			if (o === s || Math.hypot(x, z) > 2 * r) continue;
			const half = (o[0] ** 2 + o[1] ** 2 - s[0] ** 2 - s[1] ** 2) / 2;
			ring = clipped(ring, (p) => p[0] * x + p[1] * z - half, mix);
		}
		for (let k = 0; k < sides; k++) {
			const [a, b] = [ends[k]!, ends[(k + 1) % sides]!];
			const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
			ring = clipped(
				ring,
				(p) => ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / l,
				mix
			);
		}
		const light = L.poolLight * (0.45 + 0.55 * chance(i, 32));
		const skin = paint(L.floor, 0.35);
		const edge = paint(scaleRGB(L.pool, light * 0.85), 1);
		const mid = corner(s, paint(scaleRGB(L.pool, light), 1));
		// As round as its patch has room for.
		const shore = ring.flatMap((p, k): Flat[] => [p, lerp(p, ring[(k + 1) % ring.length]!, 0.5)]);
		const off = (p: Flat) => Math.hypot(p[0] - s[0], p[1] - s[1]);
		const size = Math.min(...shore.map(off)) * (0.62 + 0.2 * chance(i, 31));
		const pool = shore.map((p): Flat => lerp(s, p, size / off(p)));
		shore.forEach((p, k) => {
			const j = (k + 1) % shore.length;
			out.ring([
				corner(p, skin),
				corner(shore[j]!, skin),
				corner(pool[j]!, skin),
				corner(pool[k]!, skin)
			]);
			out.ring([mid, corner(pool[k]!, edge), corner(pool[j]!, edge)]);
		});
	});
	return out.g;
}

/** The chamber as it is drawn: its wall, with all that is on it, and its floor. */
export const chamberShape = (hive: Hive): { wall: Lit; floor: Lit } => ({
	wall: wallShape(hive),
	floor: floorShape(hive)
});

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vNormal;
varying vec4 vColor;
void main() {
	vec4 w = world * vec4(position, 1.0);
	vPos = w.xyz;
	vNormal = normal;
	vColor = color;
	gl_Position = viewProjection * w;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec4 vColor;
uniform vec3 eye;
// x: how bright it is by the hive's own mood, 1 calm; y: where it is in a breath (radians).
uniform vec2 breath;
${HAZE_GLSL}
void main() {
	vec3 n = normalize(vNormal);
	// Pink light off the floor, blue off the crown, and a cel's two steps of shade.
	vec3 from = mix(vec3(1.15, 0.72, 0.9), vec3(0.85, 0.85, 1.15), n.y * 0.5 + 0.5);
	float d = dot(n, vec3(0.36, 0.8, 0.48));
	float shade = 0.62 + 0.2 * smoothstep(-0.34, -0.3, d) + 0.34 * smoothstep(0.26, 0.3, d);
	// Its light goes up the wall a breath at a time.
	float own = breath.x * (0.9 + 0.1 * sin(breath.y - vPos.y * 0.16));
	vec3 color = vColor.rgb * mix(from * shade, vec3(own), min(vColor.a, 1.0)) * max(vColor.a, 1.0);
	gl_FragColor = vec4(cityHaze(color, length(vPos - eye)), 1.0);
}`;

/** What the chamber is painted with: its own light, so nothing of the sun's and no shadows. */
export function chamberMaterial(scene: Scene, look: CityLook, name: string): ShaderMaterial {
	const m = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'normal', 'color'],
			uniforms: ['world', 'viewProjection', 'eye', 'breath', ...HAZE_UNIFORMS]
		}
	);
	setHaze(m, look);
	m.backFaceCulling = false;
	return m;
}
