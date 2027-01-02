/**
 * The Invid hive (#4365, Experimental `?alphahives=on`): a big dome in a crater out in the
 * ruined city, seen from across the map, with Flowers of Life all round it.
 *
 * David, 2026-12-31: hives are where the Invid come from, and it looks like the show's: a
 * big dome, in a crater, inside the ruined city so that you can creep up on it.
 *
 * Here is where it stands and what stands of it. What a run does with it is ./hiveStep's.
 *
 * - **The place** is the seed's (`placeHive`), before the standing ruins are laid, so they
 *   fill in round it. Nothing of the town's own (its streets, its houses) gives way.
 * - **The crater** is a rim heaped up from the flat ground, not a hole in it: the ground is
 *   flat everywhere on Earth. Its solids are `CityLayout.land`'s, so it is walked on, driven
 *   over and shot at as a dune is. The rim is broken through in three places.
 * - **The chamber** (#4366) is all of the dome's inside, one room about 80 m across, with two
 *   ways in: one a jet fits through, and one a Cyclone does and no Invid. How it looks is
 *   render/city/hiveChamber's (#4367).
 * - **The flowers** run in through each of those and up to the dome, near enough to one
 *   another that somebody going from one to the next is never out of them, and more lie
 *   about. They are patches like the town's (./flowers), but with no pod.
 *
 * Engine-free, on random streams of its own. Taste call (taste:silhouettes): every number is
 * the builder's guess, not yet seen by David. What is the show's is in Canon.md.
 */
import { seeded } from '../breach/random';
import type { Rect } from '../city/layout';
import { facesOf, type Cut } from '../collision/cuts';
import type { Box } from '../collision/proxy';
import { LAYER } from '../world/layers';
import type { WorldBox } from '../world/world';
import { PATCH, stalksOf, type Patch } from './flowers';
import { hangarQuarter } from './alphaHangar';
import { HIVE_REACH } from './hiveRing';
import { outwards, type Mound } from './land';
import { atMesa } from './mesa';
import { podsOf, type Pod, type PodStates } from './hivePods';
import type { Spot } from './openGround';

export const HIVE = {
	/** From its middle to the foot of the crater's outer slope (m). */
	reach: HIVE_REACH,
	/** The dome: across its foot by half, and how tall (m). Twice the tallest house downtown, so it shows over them. */
	dome: { half: 42, tall: 54 },
	/** How thick the dome is (m), and its crown, which the waves wait in. */
	shell: { wall: 1.6, crown: 6, crownUp: 0.8 },
	/**
	 * The ways in through it (#4366), each at one of the `gaps`: its outline from foot to foot, across and up (m).
	 * The big one takes a jet on its feet; the low one a Cyclone and its rider, and nothing of the Invid's.
	 */
	doors: [
		{
			gap: 0,
			invid: true,
			outline: [
				[-9, 0],
				[-9, 10.6],
				[-5.5, 14],
				[5.5, 14],
				[9, 10.6],
				[9, 0]
			]
		},
		{
			gap: 1,
			invid: false,
			outline: [
				[-2, 0],
				[-2, 1.8],
				[-1.1, 2.6],
				[1.1, 2.6],
				[2, 1.8],
				[2, 0]
			]
		}
	],
	/** Its canisters (#4366), in heaps of as many as a belt holds: how many, in heaps of how many, how far out from the middle, and how far each lies from its heap's (m). */
	cans: { many: 15, heap: 3, out: 31, apart: 6 },
	/** With somebody inside, the first more of its guards sets out after this long, and another this often (ms); never more up than this, nor more Invid in all. */
	calls: { firstMs: 3000, everyMs: 8000, most: 8, mostInvid: 16 },
	/** From this wave (0 the first) the town's own canisters come back at this share of their pace: the Invid are gathering them. */
	gathers: { from: 3, pace: 0.45 },
	/** The rim: the foot of its inner slope, its crest from and to, the foot of its outer slope, all from the middle, and how high (m). */
	rim: { inner: 54, crest: [63, 65.5], outer: 79, tall: 6 },
	/** The rim is this many lengths, and this many of them are missing: the ways in. */
	lengths: 24,
	gaps: 3,
	/** Its roots: how many, how far out they reach (m), how high up the dome, half as thick, and how far round from a way in (radians). */
	roots: { many: 9, out: 50, up: 17, half: 1.7, aside: 0.17 },
	/** The flowers by each way in: from and to, off the middle, no further from one to the next than keeps you in them, and how far to each side is kept clear for them (m). */
	lane: { from: 45.5, to: 101, apart: 5, half: 5 },
	/** ...and how many more lie about the floor and the crater's foot, no nearer another than this (m). */
	strewn: 16,
	strewnApart: 7,
	/** ...and none of them further out from the crater's foot than this (m). */
	strewnOut: 24,
	/** How far out of the middle of town it stands (m, land `outwards`): among the ruins, past the streets and short of the sand. */
	out: [225, 300],
	/** ...and how far along it (m, x): where ruins stand on both sides of it (./ruinBlocks `RUIN_BOUNDS`), never out past the last of them. */
	along: [-320, 270],
	/** No nearer than this to where a run starts (m), nor to the way the chase comes in. */
	start: 220,
	/** Two more things keep this clear of the crater's foot (m). */
	clear: 3,
	/** A shot or an engine this near its middle sets off the alarm (m), and so does being seen there. */
	hears: 130,
	/** With everybody further off than this (m) for `calmMs`, it settles. */
	away: 150,
	calmMs: 20_000,
	/** Its guards: how many Scouts, how many Shock Troopers, and how many of them all are in the chamber (#4366). A few, for a phone thinks for these too. */
	guards: { scouts: 3, troopers: 1, inside: 2 },
	/** They go round it this far out (m), and no further from it than this after anybody. */
	round: 57,
	leash: 170,
	/** With nobody this near it (m), and nothing on their minds, they stand still: no phone thinks for what nobody can see. */
	wakes: 260,
	/** Set off, where that was calls its guards for this long (ms). */
	callMs: 6000,
	/** A wave leaves by its crown, this high (m), straight up at first, for this long (ms), at this speed (m/s). */
	launch: { up: 52, straightMs: 3500, speed: 24 }
} as const;

/** A hive as the town's layout carries it. */
export interface Hive extends Spot {
	/** Which way its big mouth looks (radians, 0 = +z): out through the first gap. */
	readonly turn: number;
	/** The ways through the rim (radians). */
	readonly gaps: readonly number[];
	/** What stands of it, for core/world/city, which imports nothing of Earth's own (#1432): the dome in pieces, then its roots. */
	readonly built: readonly WorldBox[];
	/** The dome whole, its chamber, and its roots, as they are drawn. */
	readonly dome: Box;
	readonly chamber: Box;
	readonly roots: readonly Box[];
	/** The pods in its chamber's wall, a Shock Trooper asleep in each (#4502). */
	readonly pods: readonly Pod[];
}

/** What a run knows of it: where it was last set off, and how long ago; null while it is calm. */
export interface HiveRun {
	readonly alarm: {
		readonly at: { readonly x: number; readonly y: number; readonly z: number };
		/** Since it was last set off, and since anybody was last near (ms). */
		readonly ms: number;
		readonly quietMs: number;
	} | null;
	/** Which of its canisters have been taken since it was last full (#4366), by their place in `cansOf`. */
	readonly taken?: readonly number[];
	/** How many waves had been beaten when it last filled up. */
	readonly beaten?: number;
	/** How long somebody has been inside (ms), and how many more guards that has brought. Absent: nobody is. */
	readonly inside?: { readonly ms: number; readonly called: number };
	/** Extra stolen canisters banked into an already-full hive by hangar raiders (#4369), by their slot id (`>= HIVE.cans.many`). */
	readonly extra?: readonly number[];
	/** Next extra canister slot offset (#4369). */
	readonly extraNext?: number;
	/** Its pods, by their place in `Hive.pods` (#4502). Absent: nothing has happened to any. */
	readonly pods?: PodStates;
	/** This raid's sleepers: guards put down with somebody inside, how many woke for it, and the clock the next may from (ms). */
	readonly wakes?: { readonly cleared: number; readonly woken: number; readonly nextAt: number };
}

export interface LaidHive {
	readonly hive: Hive;
	/** The crater, for `CityLayout.land`. */
	readonly land: readonly Mound[];
	/** ...and for `CityLayout.flowers`, after the town's own. */
	readonly flowers: readonly Patch[];
}

const TURN = 2 * Math.PI;
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** How far (m) on plan (x, z) is from the middle of `hive`. */
export const fromHive = (hive: Spot, p: Spot): number => gap(hive, p);

/** Whether a thing reaching `by` round (x, z) would be in the crater. False where there is none. */
export const atHive = (hive: Spot | undefined, x: number, z: number, by = 0): boolean =>
	!!hive && gap(hive, { x, z }) < HIVE.reach + HIVE.clear + by;

const square = ({ x, z }: Spot, by: number): Rect => ({
	x0: x - by,
	x1: x + by,
	z0: z - by,
	z1: z + by
});
/** What the flowers by the way in at `a` need outside the crater at `at`. */
const laneRects = (at: Spot, a: number): Rect[] => {
	const { to, half } = HIVE.lane;
	const out: Rect[] = [];
	for (let r = HIVE.reach; r <= to; r += half)
		out.push(square({ x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r }, half));
	return out;
};
/** All of `hive`'s ground on plan, for placers that keep off rects: its crater's square, and the flowers by each way in. */
export const hiveRects = (hive: Pick<Hive, 'x' | 'z' | 'gaps'>): Rect[] => [
	square(hive, HIVE.reach),
	...hive.gaps.flatMap((a) => laneRects(hive, a))
];

const offRect = (r: Rect, { x, z }: Spot) =>
	Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/**
 * Where the hive of `seed`'s town stands: somewhere among the ruins, its whole crater clear
 * of `off` (the streets and the houses), of where a run starts, and of the way in from the
 * mesa. Null if there is nowhere.
 */
export function placeHive(seed: number, off: readonly Rect[], start: Spot): Spot | null {
	const rnd = seeded((seed ^ 0x4365_a1) >>> 0);
	const between = (from: number, to: number) => from + (to - from) * rnd();
	for (let k = 0; k < 6000; k++) {
		const at = { x: between(HIVE.along[0], HIVE.along[1]), z: (rnd() * 2 - 1) * HIVE.out[1] };
		const out = outwards(at.x, at.z);
		// On the other side of the main street from the hangar (#4362): never near it.
		if (at.z * hangarQuarter(seed).z > 0) continue;
		if (out < HIVE.out[0] || out > HIVE.out[1]) continue;
		// The chase comes in from the west, along the main street.
		if (at.x < 0 && Math.abs(at.z) < HIVE.reach + 90) continue;
		if (gap(at, start) < HIVE.start || atMesa(at.x, at.z, HIVE.reach + 20)) continue;
		if (off.some((r) => offRect(r, at) < HIVE.reach + HIVE.clear)) continue;
		return at;
	}
	return null;
}

/** A plane's half-space through (`r` out, `y` up), sloping out as `out` and `up`, `a` round. */
const plane = (a: number, out: number, up: number, r: number, y: number): Cut => {
	const l = Math.hypot(out, up);
	return {
		normal: { x: (Math.sin(a) * out) / l, y: up / l, z: (Math.cos(a) * out) / l },
		offset: (out * r + up * y) / l
	};
};

/** The convex solid inside `planes` (from the hive's middle at the ground), within `c` ± `half`. */
function solid(
	at: Spot,
	planes: readonly Cut[],
	c: { x: number; y: number; z: number },
	half: { x: number; y: number; z: number }
): Box {
	return {
		center: { x: at.x + c.x, y: c.y, z: at.z + c.z },
		half,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		cuts: planes.map(({ normal: n, offset }) => ({
			normal: n,
			offset: offset - n.x * c.x - n.y * c.y - n.z * c.z
		}))
	};
}

/**
 * The dome's plates, foot to crown: how far up it each ring of them faces (radians over the
 * level), and how many. None sits quite where it should (`astray`, a share of its place, and
 * radians up or down): it grew. Only the foot's are all at one height, so it stands true.
 */
export const DOME = {
	rings: [
		[0.1, 15],
		[0.34, 15],
		[0.58, 14],
		[0.82, 12],
		[1.06, 8],
		[1.3, 5]
	],
	astray: [0.3, 0.07]
} as const;
/** How far under the ground what stands goes (m). */
const SUNK = 1;
/** Whoever gets about by it is no taller than this (m): what leans out higher up is not in their way. */
const FOOT = 6;
/** Two of its plates can meet where the one looks at least this far along the other (the cosine between them): at 0 not a piece of it is another shape than with all of them tried. */
const BESIDE = 0;

const flip = ({ normal: n, offset }: Cut, by = 0): Cut => ({
	normal: { x: -n.x, y: -n.y, z: -n.z },
	offset: -(offset - by)
});
const FLOOR: Cut = { normal: { x: 0, y: -1, z: 0 }, offset: SUNK };

/** What is round `p`, anticlockwise from above with z up the page, as ./openGround asks. */
function outlineOf(points: readonly Spot[]): Spot[] {
	const all = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
	const half = (of: readonly Spot[]) => {
		const out: Spot[] = [];
		for (const p of of) {
			for (; out.length > 1; out.pop()) {
				const [a, b] = [out.at(-2)!, out.at(-1)!];
				if ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x) > 1e-3) break;
			}
			if (!out.length || gap(out.at(-1)!, p) > 1e-2) out.push(p);
		}
		return out.slice(0, -1);
	};
	return [...half(all), ...half([...all].reverse())];
}

/** How much ground is inside `plan` (m²). */
const areaOf = (plan: readonly Spot[]): number =>
	plan.reduce((sum, a, k) => {
		const b = plan[(k + 1) % plan.length]!;
		return sum + (a.x * b.z - b.x * a.z) / 2;
	}, 0);

/** The solid inside `planes`, in a box no bigger than it, with only those planes it has a face on; null for none. */
function tight(
	at: Spot,
	planes: readonly Cut[]
): { box: Box; plan: Spot[]; kept: readonly Cut[] } | null {
	const faces = facesOf(planes);
	const points = faces.flatMap((f) => f.ring);
	if (faces.length < 4) return null;
	const span = (of: (p: (typeof points)[number]) => number) => {
		const all = points.map(of);
		const [low, high] = [Math.min(...all), Math.max(...all)];
		return [(low + high) / 2, (high - low) / 2] as const;
	};
	const [x, hx] = span((p) => p.x);
	const [y, hy] = span((p) => p.y);
	const [z, hz] = span((p) => p.z);
	if (Math.min(hx, hy, hz) < 0.01) return null;
	// It leans in over the chamber: by the ground it is where its foot is.
	const kept = faces.map(({ normal, offset }) => ({ normal, offset }));
	const low = facesOf([...kept, { normal: { x: 0, y: 1, z: 0 }, offset: FOOT }]);
	const foot = low.length > 3 ? outlineOf(low.flatMap((f) => f.ring)) : [];
	// One that hardly comes down that far has no outline there to speak of: it has all of its own.
	const plan = areaOf(foot) > 0.05 ? foot : outlineOf(points);
	// A sliver, thinner than a hair.
	if (areaOf(plan) < 0.01) return null;
	return {
		box: solid(at, kept, { x, y, z }, { x: hx, y: hy, z: hz }),
		plan: plan.map((p) => ({ x: at.x + p.x, z: at.z + p.z })),
		kept
	};
}

/** A way in, `a` round: each side of its outline as a plane facing out of it. */
function doorSides(a: number, outline: readonly (readonly [number, number])[]): Cut[] {
	const [s, c] = [Math.sin(a), Math.cos(a)];
	return outline.slice(1).map(([u1, y1], k) => {
		const [u0, y0] = outline[k]!;
		const l = Math.hypot(u1 - u0, y1 - y0);
		// Up one side, over, and down the other: out of it is to the left.
		const [u, y] = [-(y1 - y0) / l, (u1 - u0) / l];
		return { normal: { x: u * c, y, z: -u * s }, offset: u * u0 + y * y0 };
	});
}

interface Dome {
	readonly whole: Box;
	readonly chamber: Box;
	readonly pieces: WorldBox[];
}

/**
 * The dome: flat plates laid against an egg, each as thick as the wall, and the ways in
 * (`doors`) cut through those they meet. Each piece has its own outline on the ground, but
 * for a way no Invid fits through: to them that is the wall it is in.
 */
function dome(at: Spot, seed: number, gaps: readonly number[]): Dome {
	const rnd = seeded((seed ^ 0x4365_c3) >>> 0);
	const { half: a, tall: b } = HIVE.dome;
	const { wall, crown, crownUp } = HIVE.shell;
	const planes = DOME.rings.flatMap(([up, many], ring) => {
		const turn = rnd() * TURN;
		return Array.from({ length: many }, (_, k) => {
			const [aside, over] = [(rnd() * 2 - 1) * DOME.astray[0], (rnd() * 2 - 1) * DOME.astray[1]];
			const t = ring ? up + over : up;
			const [c, s] = [Math.cos(t), Math.sin(t)];
			return plane(turn + ((k + aside) / many) * TURN, c / a, s / b, a * c, b * s);
		});
	});
	const inner = planes.map((p): Cut => ({
		normal: p.normal,
		offset: p.offset - (p.normal.y > crownUp ? crown : wall)
	}));
	const top: Cut = { normal: { x: 0, y: 1, z: 0 }, offset: b };
	const whole = tight(at, [...planes, top, FLOOR])!;
	const chamber = tight(at, [...inner, top, FLOOR])!;
	const doors = HIVE.doors.map(({ gap: k, outline, invid }) => {
		const way = gaps[k]!;
		// Only on its own side of the dome.
		const near: Cut = {
			normal: { x: -Math.sin(way), y: 0, z: -Math.cos(way) },
			offset: 0
		};
		/** Whether a plate that looks along `n` could be anywhere by it. */
		const faces = (n: Cut['normal']) => n.x * near.normal.x + n.z * near.normal.z < -BESIDE;
		return { sides: doorSides(way, outline), near, invid, faces };
	});
	const pieces: WorldBox[] = [];
	inner.forEach((back, i) => {
		// Those that face anything like its way: no other comes near it, and to try them all takes ten times as long.
		const beside = ({ normal: n }: Cut) =>
			n.x * back.normal.x + n.y * back.normal.y + n.z * back.normal.z > BESIDE;
		// What is out past its inner side and none before it's, so that no two share any of it.
		const plate = [
			...planes.filter(beside),
			top,
			FLOOR,
			flip(back),
			...inner.slice(0, i).filter(beside)
		];
		const one = tight(at, plate);
		if (!one) return;
		const door = doors.find(
			(d) => d.faces(back.normal) && tight(at, [...one.kept, ...d.sides, d.near])
		);
		const add = (it: { box: Box; plan: Spot[] } | null) => {
			if (it) pieces.push({ box: it.box, plan: it.plan, layers: LAYER.STRUCTURE });
		};
		if (!door) return add(one);
		// What is past its first side, then what is past the next and not the first, and so on.
		door.sides.forEach((side, j) => {
			const cut = tight(at, [...one.kept, flip(side), ...door.sides.slice(0, j)]);
			add(cut && !door.invid ? { box: cut.box, plan: one.plan } : cut);
		});
	});
	return { whole: whole.box, chamber: chamber.box, pieces };
}

/** How far out (m) the faces of `box` are, from the middle of the hive `at`, `a` round: `u` across that and `y` up. */
export function wallAt(box: Box, at: Spot, a: number, u: number, y: number): number {
	const [s, c] = [Math.sin(a), Math.cos(a)];
	const from = {
		x: at.x + u * c - box.center.x,
		y: y - box.center.y,
		z: at.z - u * s - box.center.z
	};
	let out = Infinity;
	for (const { normal: n, offset } of box.cuts ?? []) {
		const along = n.x * s + n.z * c;
		if (along < 1e-6) continue;
		out = Math.min(out, (offset - n.x * from.x - n.y * from.y - n.z * from.z) / along);
	}
	return out;
}

/** Where its canisters lie (#4366): in heaps round the chamber, none of them before the big way in. */
export function cansOf(hive: Pick<Hive, 'x' | 'z' | 'turn'>): Spot[] {
	const { many, heap, out, apart } = HIVE.cans;
	return Array.from({ length: many }, (_, k) => {
		const nth = Math.floor(k / heap);
		const a = hive.turn + ((nth + 0.5) / (many / heap)) * TURN;
		const b = a + ((k % heap) / heap) * TURN;
		return {
			x: hive.x + Math.sin(a) * out + Math.sin(b) * apart,
			z: hive.z + Math.cos(a) * out + Math.cos(b) * apart
		};
	});
}

/** Whether `p` is in the chamber of `hive`, or in a way into it. */
export const inHive = (hive: Spot, p: { x: number; y: number; z: number }): boolean =>
	gap(hive, p) < HIVE.dome.half - HIVE.shell.wall && p.y < HIVE.dome.tall;

/** One root: a fin leaning on the dome, `a` round it. */
function root(at: Spot, a: number, chamber: Box): { box: Box; plan: Spot[] } {
	const { out, up, half } = HIVE.roots;
	const inner = HIVE.dome.half - 14;
	// It ends in the thick of the wall: the chamber is clear of it.
	const foot = Math.max(...[-half, 0, half].map((u) => wallAt(chamber, at, a, u, 0))) + 0.2;
	const across = a + Math.PI / 2;
	const planes: Cut[] = [
		// Its back, from its tip on the ground up to the dome.
		plane(a, up, out - inner - 6, out, 0),
		// Its sides, drawn in toward the top.
		plane(across, 1, 0.07, half, 0),
		plane(across + Math.PI, 1, 0.07, half, 0),
		plane(a + Math.PI, 1, 0, -foot, 0)
	];
	const mid = (foot + out) / 2;
	const r = (out - foot) / 2 + half + 2;
	const box = solid(
		at,
		planes,
		{ x: Math.sin(a) * mid, y: (up - SUNK) / 2, z: Math.cos(a) * mid },
		{ x: r, y: (up + SUNK) / 2, z: r }
	);
	const corner = (along: number, side: number): Spot => ({
		x: at.x + Math.sin(a) * along + Math.cos(a) * side,
		z: at.z + Math.cos(a) * along - Math.sin(a) * side
	});
	const plan = [corner(foot, half), corner(out, half), corner(out, -half), corner(foot, -half)];
	return { box, plan };
}

/** One length of the rim, `a` round, `open` on the sides where the next is missing. */
function length(at: Spot, a: number, open: readonly [boolean, boolean], tall: number): Box {
	const { inner, crest, outer } = HIVE.rim;
	const wide = Math.PI / HIVE.lengths;
	const c = Math.cos(wide);
	/** The end it has on one side: square to the next length, or fallen in where that is missing. */
	const end = (side: 1 | -1, fallen: boolean): Cut => {
		const t = a + side * (wide + Math.PI / 2);
		if (!fallen) return plane(t, 1, 0, 0, 0);
		// Through its foot, leaning in over the rest of it.
		return plane(t, 1, 0.9, 0, 0);
	};
	const planes: Cut[] = [
		plane(a, tall, outer - crest[1], outer * c, 0),
		plane(a + Math.PI, tall, crest[0] - inner, -inner * c, 0),
		end(-1, open[0]),
		end(1, open[1])
	];
	const mid = (inner + outer) / 2;
	const r = Math.hypot((outer - inner) / 2, outer * Math.sin(wide)) + 1;
	return solid(
		at,
		planes,
		{ x: Math.sin(a) * mid, y: (tall - SUNK) / 2, z: Math.cos(a) * mid },
		{ x: r, y: (tall + SUNK) / 2, z: r }
	);
}

/** The hive at `at`, as the seed has it, its ways in turned to where there is room outside them: off `off`, the houses. */
export function layHive(seed: number, at: Spot, off: readonly Rect[] = []): LaidHive {
	const rnd = seeded((seed ^ 0x4365_b2) >>> 0);
	const { lengths } = HIVE;
	// The ways in, a third of the way round from each other or nearly, each where a length is missing.
	const begins = Math.floor(rnd() * lengths);
	const nudged = Array.from({ length: HIVE.gaps }, (_, k) => (k ? Math.floor(rnd() * 3) - 1 : 0));
	const round = (k: number) => (k / lengths) * TURN;
	const from = (first: number) =>
		nudged.map((by, k) => (first + (k * lengths) / HIVE.gaps + by + lengths) % lengths);
	const meets = (p: Rect, q: Rect) => p.x0 < q.x1 && p.x1 > q.x0 && p.z0 < q.z1 && p.z1 > q.z0;
	const blocked = (ways: readonly number[]) =>
		ways.filter((k) => laneRects(at, round(k)).some((r) => off.some((o) => meets(r, o)))).length;
	const turns = Array.from({ length: lengths }, (_, k) => from((begins + k) % lengths));
	const missing = turns.reduce((best, t) => (blocked(t) < blocked(best) ? t : best));
	const gaps = missing.map(round);
	const turn = gaps[0]!;

	const land: Mound[] = [];
	for (let k = 0; k < lengths; k++) {
		const [height, own] = [rnd(), rnd()];
		if (missing.includes(k)) continue;
		const open = [-1, 1].map((by) => missing.includes((k + by + lengths) % lengths)) as [
			boolean,
			boolean
		];
		const box = length(at, round(k), open, HIVE.rim.tall * (0.86 + 0.14 * height));
		// A slope like a dune's, which a foot and a wheel go up.
		land.push({ kind: 'crater', box: { ...box, gentle: true }, seed: own });
	}

	const egg = dome(at, seed, gaps);
	const built: WorldBox[] = [...egg.pieces];
	const roots: Box[] = [];
	const { many } = HIVE.roots;
	for (let k = 0; k < many; k++) {
		// Never in the way of somebody coming in by a gap: to one side of it.
		let a = turn + ((k + 0.5) / many) * TURN;
		for (const g of gaps) {
			const off = a - g - TURN * Math.round((a - g) / TURN);
			if (Math.abs(off) < HIVE.roots.aside) a += (off < 0 ? -1 : 1) * HIVE.roots.aside - off;
		}
		const fin = root(at, a, egg.chamber);
		roots.push(fin.box);
		built.push({ ...fin, layers: LAYER.STRUCTURE });
	}
	const hive = {
		...at,
		turn,
		gaps,
		built,
		dome: egg.whole,
		chamber: egg.chamber,
		roots,
		pods: podsOf(at, egg.chamber, gaps)
	};
	return { hive, land, flowers: flowersOf(at, gaps, rnd) };
}

/** The flowers round it: in through each gap in an unbroken line, and strewn about. */
function flowersOf(at: Spot, gaps: readonly number[], rnd: () => number): Patch[] {
	const range = (from: number, to: number) => from + (to - from) * rnd();
	const out: Patch[] = [];
	const grow = (a: number, r: number, across = 0) => {
		const [s, c] = [Math.sin(a), Math.cos(a)];
		out.push({
			kind: 'hive',
			x: at.x + s * r + c * across,
			z: at.z + c * r - s * across,
			seed: rnd(),
			stalks: stalksOf(range)
		});
	};
	const { from, to, apart } = HIVE.lane;
	for (const a of gaps)
		for (let r = from; r <= to; r += apart) grow(a, r, 1.7 * Math.sin(r * 0.35 + a));
	const { dome: egg, rim, strewn, strewnApart, roots } = HIVE;
	for (let k = 0, left = strewn; left > 0 && k < 600; k++) {
		const a = range(0, TURN);
		// On the floor or outside, never on the rim's slopes.
		const r =
			rnd() < 0.5
				? range(roots.out + 1, rim.inner - PATCH.spread + 1)
				: range(rim.outer + PATCH.spread, rim.outer + HIVE.strewnOut - PATCH.spread);
		const p = { x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r };
		if (r < egg.half + PATCH.spread || out.some((o) => gap(o, p) < strewnApart)) continue;
		grow(a, r);
		left--;
	}
	return out;
}

/** `laid`'s flowers, less any strewn outside its crater and its ways in that would grow through `off`: what was built there since. */
export function hiveFlowersOff({ hive, flowers }: LaidHive, off: readonly Rect[]): Patch[] {
	const own = hiveRects(hive);
	return flowers.filter(
		(p) => own.some((r) => offRect(r, p) === 0) || off.every((r) => offRect(r, p) >= PATCH.spread)
	);
}
