/**
 * The way into the Earth town (#2905; the design is #2734): one small mesa at
 * the outer edge, where the sandstorm is, a tunnel through it with one bend,
 * and on its far side a fenced yard of crates, where the opening happens.
 *
 * David: "There's like a tunnel basically that goes into like a small, like a
 * mountain or something like that. And the intro takes place on the other side,
 * and when you come in through the mountain, like if the rocks come down behind
 * you, after the Invid, and then now you're like in the town area, and there's
 * no going back to the intro area."
 *
 * The mesa stands twice: once by the yard, in a corner of the ground beyond the
 * storm, and once by the town. Both have the same tunnel. In the dark of its
 * bend, where neither end can be seen, whoever rides through is moved from the
 * one to the same spot in the other (`passage`), so there is nothing to see and
 * nothing to load. The yard is laid only for a run that starts there; any other
 * finds the tunnel shut already.
 *
 * Everything solid is convex cut boxes (collision/cuts), and what is drawn
 * (render/city/mesaView) is drawn from those same boxes. What a run does with it
 * is ./mesaStep's.
 *
 * Engine-free, nothing random. Every number is Scout's pick or the builder's
 * guess (taste:silhouettes, taste:pacing), not yet seen by David.
 */
import type { Placement } from '../city/dressing';
import type { ItemRef } from '../city/kits';
import type { Cut } from '../collision/cuts';
import { box, type Box } from '../collision/proxy';

/** A spot on plan. In a mesa's own frame x runs out of the town's mouth, from the middle of it. */
interface Spot {
	readonly x: number;
	readonly z: number;
}

export const TUNNEL = {
	/** Half its width, and its height (m): a Cyclone with an Invid (3.75 m wide) behind it. */
	half: 4.5,
	tall: 6.5,
	/** Its middle line, from the yard's mouth to the town's: straight, one bend, straight. */
	line: [
		{ x: -92, z: -40 },
		{ x: -60, z: -40 },
		{ x: -36, z: 0 },
		{ x: 0, z: 0 }
	],
	/** Past this (its own x) one is in the town's, short of it in the yard's. */
	swap: -48,
	/** Its floor, over the sand (m). */
	floor: 0.12
} as const satisfies {
	half: number;
	tall: number;
	line: readonly [Spot, Spot, Spot, Spot];
	swap: number;
	floor: number;
};

/** Where the town's mouth is in the one by the town, and in the one by the yard. */
export const MESA_AT = {
	town: { x: -700, z: 0 },
	yard: { x: -608, z: -620 }
} as const satisfies Record<string, Spot>;
export type Side = keyof typeof MESA_AT;

/** How tall it stands (m): its body, and the cap on it. */
export const MESA_TALL = { body: 27, cap: 36 } as const;

/** Its outline on plan, in its own frame, anticlockwise from above (z up the page). The mouth's side is square to x. */
const OUTLINE: Readonly<Record<Side, readonly Spot[]>> = {
	// Deep: its back is lost in the thick of the storm, so nobody sees there is no yard behind it.
	town: [
		{ x: 0, z: -24 },
		{ x: 0, z: 27 },
		{ x: -20, z: 47 },
		{ x: -62, z: 54 },
		{ x: -118, z: 40 },
		{ x: -134, z: 8 },
		{ x: -134, z: -26 },
		{ x: -112, z: -54 },
		{ x: -56, z: -60 },
		{ x: -16, z: -44 }
	],
	yard: [
		{ x: 40, z: -30 },
		{ x: 40, z: 6 },
		{ x: 18, z: 34 },
		{ x: -36, z: 42 },
		{ x: -92, z: 30 },
		{ x: -92, z: -78 },
		{ x: -50, z: -88 },
		{ x: 4, z: -72 }
	]
};

/** How far its sides lean in, by the metre of height: too steep to climb. */
const LEAN = { body: 0.16, cap: 0.05 } as const;
/** The cap stands this far in from the body's edge (m). */
const INSET = 2.2;

/** What each solid of it is, for the brush: the rock, the cap, the tunnel's floor. */
export type RockKind = 'body' | 'roof' | 'cap' | 'floor' | 'buttress';
export interface Rock {
	readonly kind: RockKind;
	readonly box: Box;
}

interface Plane {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Inside where x·X + y·Y + z·Z <= at. */
	readonly at: number;
}

/** The convex solid inside `planes`, y0 to y1, within `round` on plan, its frame's origin at `o`. */
function hull(
	o: Spot,
	planes: readonly Plane[],
	[y0, y1]: readonly [number, number],
	round: { x0: number; x1: number; z0: number; z1: number }
): Box {
	const c = { x: (round.x0 + round.x1) / 2, y: (y0 + y1) / 2, z: (round.z0 + round.z1) / 2 };
	const cuts = planes.map((p): Cut => {
		const l = Math.hypot(p.x, p.y, p.z);
		const normal = { x: p.x / l, y: p.y / l, z: p.z / l };
		return { normal, offset: p.at / l - normal.x * c.x - normal.y * c.y - normal.z * c.z };
	});
	return {
		...box(
			{ x: o.x + c.x, y: c.y, z: o.z + c.z },
			{ x: (round.x1 - round.x0) / 2, y: (y1 - y0) / 2, z: (round.z1 - round.z0) / 2 }
		),
		cuts
	};
}

/** The half-planes of an outline: each side's, leaning in `lean` a metre up from height `from`, moved `inset` in. */
function sides(outline: readonly Spot[], lean: number, from = 0, inset = 0): Plane[] {
	return outline.map((a, i) => {
		const b = outline[(i + 1) % outline.length]!;
		const l = Math.hypot(b.x - a.x, b.z - a.z);
		// Anticlockwise seen with z up: the outside is to the right of a side's run.
		const [x, z] = [(b.z - a.z) / l, -(b.x - a.x) / l];
		return { x, y: lean, z, at: x * a.x + z * a.z + lean * from - inset };
	});
}

const boundsOf = (outline: readonly Spot[]) => ({
	x0: Math.min(...outline.map((p) => p.x)),
	x1: Math.max(...outline.map((p) => p.x)),
	z0: Math.min(...outline.map((p) => p.z)),
	z1: Math.max(...outline.map((p) => p.z))
});

/** The tunnel's wall on one side of its line (`side` +1 for +z), its corners mitred. */
export function tunnelWall(side: 1 | -1, out = 0): Spot[] {
	const { line, half } = TUNNEL;
	const by = side * (half + out);
	const off = line.slice(1).map((b, i) => {
		const a = line[i]!;
		const l = Math.hypot(b.x - a.x, b.z - a.z);
		return { x: -(b.z - a.z) / l, z: (b.x - a.x) / l };
	});
	return line.map((p, i) => {
		const a = off[Math.max(i - 1, 0)]!;
		const b = off[Math.min(i, off.length - 1)]!;
		// Along the bisector, far enough out to be `by` off both.
		const k = by / (1 + a.x * b.x + a.z * b.z);
		return { x: p.x + (a.x + b.x) * k, z: p.z + (a.z + b.z) * k };
	});
}

/** The half-plane past the line a→b on its `side`. */
function past(a: Spot, b: Spot, side: 1 | -1): Plane {
	const l = Math.hypot(b.x - a.x, b.z - a.z);
	const [x, z] = [(side * (b.z - a.z)) / l, (-side * (b.x - a.x)) / l];
	return { x, y: 0, z, at: x * a.x + z * a.z };
}

/** The solids of the mesa on `side`: the rock round its tunnel, the rock over it, the cap and the floor. */
export function mesaRocks(side: Side): Rock[] {
	const o = MESA_AT[side];
	const outline = OUTLINE[side];
	const round = boundsOf(outline);
	const body = sides(outline, LEAN.body);
	const { tall, line, floor } = TUNNEL;
	const [yard, , , town] = line;
	const out: Rock[] = [];
	const add = (kind: RockKind, b: Box) => out.push({ kind, box: b });
	const low = [-1, tall] as const;
	for (const s of [1, -1] as const) {
		const wall = tunnelWall(s);
		for (let i = 0; i + 1 < wall.length; i++) {
			const [a, b] = [wall[i]!, wall[i + 1]!];
			const x0 = i === 0 ? Math.max(round.x0, yard.x) : a.x;
			const x1 = i === wall.length - 2 ? Math.min(round.x1, town.x) : b.x;
			add('body', hull(o, [...body, past(a, b, s)], low, { ...round, x0, x1 }));
		}
	}
	// Past the end that goes nowhere on this side, whole rock.
	if (round.x0 < yard.x) add('body', hull(o, body, low, { ...round, x1: yard.x }));
	if (round.x1 > town.x) add('body', hull(o, body, low, { ...round, x0: town.x }));
	add('roof', hull(o, body, [tall, MESA_TALL.body], round));
	const lost = LEAN.body * MESA_TALL.body + INSET;
	const cap = sides(outline, LEAN.cap, MESA_TALL.body, lost);
	add('cap', hull(o, cap, [MESA_TALL.body, MESA_TALL.cap], round));
	for (let i = 0; i + 1 < line.length; i++) {
		const [n, m] = [tunnelWall(1, 0.3), tunnelWall(-1, 0.3)];
		const planes = [past(n[i]!, n[i + 1]!, -1), past(m[i]!, m[i + 1]!, 1)];
		const ends = [n[i]!, m[i]!, n[i + 1]!, m[i + 1]!];
		// Each length of floor ends on the mitre's own line, where the next begins.
		if (i > 0) planes.push(past(m[i]!, n[i]!, -1));
		if (i < line.length - 2) planes.push(past(m[i + 1]!, n[i + 1]!, 1));
		add('floor', hull(o, planes, [-1, floor], boundsOf(ends)));
	}
	for (const b of BUTTRESSES[side]) add('buttress', buttress(o, b));
	return out;
}

/** Ribs of harder rock down its sides, for the light to catch: where on plan, how thick (m), how tall. */
const BUTTRESSES: Readonly<
	Record<Side, readonly { x: number; z: number; r: number; tall: number }[]>
> = {
	town: [
		{ x: -5, z: 19, r: 8, tall: 19 },
		{ x: -4, z: -18, r: 7, tall: 23 },
		{ x: -30, z: 45, r: 9, tall: 21 },
		{ x: -76, z: 47, r: 10, tall: 24 },
		{ x: -34, z: -49, r: 9, tall: 22 },
		{ x: -84, z: -54, r: 10, tall: 20 }
	],
	yard: [
		{ x: -87, z: -14, r: 9, tall: 22 },
		{ x: -88, z: -62, r: 8, tall: 18 },
		{ x: -66, z: 33, r: 9, tall: 20 },
		{ x: -70, z: -80, r: 9, tall: 24 }
	]
};

function buttress(o: Spot, b: { x: number; z: number; r: number; tall: number }): Box {
	const n = 7;
	const ring = Array.from({ length: n }, (_, i): Spot => {
		// Uneven, and never square to anything; the same every time.
		const a = ((i + 0.3 * Math.sin(b.x + 5 * i)) / n) * Math.PI * 2;
		return { x: b.x + Math.cos(a) * b.r, z: b.z + Math.sin(a) * b.r };
	});
	return hull(o, sides(ring, 0.17), [-1, b.tall], boundsOf(ring));
}

/** (x, z) in the frame of the mesa on `side`. */
export const inMesa = (side: Side, x: number, z: number): Spot => ({
	x: x - MESA_AT[side].x,
	z: z - MESA_AT[side].z
});
/** ...and back. */
export const fromMesa = (side: Side, x: number, z: number): Spot => ({
	x: x + MESA_AT[side].x,
	z: z + MESA_AT[side].z
});

/** How far out from the tunnel's middle line the place at `p` (a mesa's own frame) is (m); Infinity past its ends. */
function offLine(p: Spot): number {
	const { line } = TUNNEL;
	if (p.x < line[0].x || p.x > line[3].x) return Infinity;
	let least = Infinity;
	for (let i = 0; i + 1 < line.length; i++) {
		const [a, b] = [line[i]!, line[i + 1]!];
		const [ux, uz] = [b.x - a.x, b.z - a.z];
		const t = Math.min(Math.max(((p.x - a.x) * ux + (p.z - a.z) * uz) / (ux * ux + uz * uz), 0), 1);
		least = Math.min(least, Math.hypot(p.x - a.x - ux * t, p.z - a.z - uz * t));
	}
	return least;
}

/** Which mesa's tunnel (x, z) is in; null outside both. */
export function tunnelAt(x: number, z: number): Side | null {
	for (const side of ['town', 'yard'] as const)
		// A mitre's corner is further from the line than the straight's wall.
		if (offLine(inMesa(side, x, z)) < TUNNEL.half + 1.5) return side;
	return null;
}

/** The corner of the ground the yard and its mesa have, all of it beyond where the storm lets anyone from the town. */
const CORNER = { x: -556, z: -565, past: 765, spine: 90 } as const;
export const atYard = (x: number, z: number): boolean =>
	x < CORNER.x && z < CORNER.z && Math.hypot(-x - CORNER.spine, z) > CORNER.past;

/** Where someone at `at` is moved to in the bend's dark: null for nowhere. */
export function passage(at: Spot): Spot | null {
	const side = tunnelAt(at.x, at.z);
	if (!side) return null;
	const to = inMesa(side, at.x, at.z).x > TUNNEL.swap ? 'town' : 'yard';
	if (to === side) return null;
	const own = inMesa(side, at.x, at.z);
	return fromMesa(to, own.x, own.z);
}

// ---- The yard ----

/** The yard, by the yard's mouth: how far it runs from the mesa, and each way along it (m). */
export const YARD = {
	deep: 52,
	wide: 30,
	/** Its fence: how tall (m), and how far apart its posts. */
	fence: 2.6,
	post: 3.25,
	/** Where the pilot starts, this far from the mesa (m). */
	start: 40,
	/** The storm stands this far from its middle, all round (m): there is room to patrol before it. */
	storm: 158
} as const;

/** The yard's mouth, in the world. */
export const YARD_MOUTH: Spot = fromMesa('yard', TUNNEL.line[0].x, TUNNEL.line[0].z);
/** The middle of the yard: what its storm stands round. */
export const YARD_MIDDLE: Spot = { x: YARD_MOUTH.x - YARD.deep / 2, z: YARD_MOUTH.z };
/** The yard on plan, inside its fence. */
export const YARD_PLAN = {
	x0: YARD_MOUTH.x - YARD.deep,
	x1: YARD_MOUTH.x,
	z0: YARD_MOUTH.z - YARD.wide,
	z1: YARD_MOUTH.z + YARD.wide
} as const;

/** The fence's three runs, each from and to: into the rock at both ends. */
export const FENCES: readonly (readonly [Spot, Spot])[] = [
	[
		{ x: YARD_PLAN.x1 + 5, z: YARD_PLAN.z1 },
		{ x: YARD_PLAN.x0, z: YARD_PLAN.z1 }
	],
	[
		{ x: YARD_PLAN.x0, z: YARD_PLAN.z1 },
		{ x: YARD_PLAN.x0, z: YARD_PLAN.z0 }
	],
	[
		{ x: YARD_PLAN.x0, z: YARD_PLAN.z0 },
		{ x: YARD_PLAN.x1 + 5, z: YARD_PLAN.z0 }
	]
];

/**
 * What keeps everyone in the yard (#2905): a strip along each run of the fence,
 * far taller than it and as deep as the ground's own edge is, since nobody
 * climbs a crate and over. Fire goes through it, as through the wire.
 */
export const YARD_KEEPS = ((): readonly { x0: number; x1: number; z0: number; z1: number }[] => {
	const { x0, x1, z0, z1 } = YARD_PLAN;
	const [deep, into] = [12, 6];
	return [
		{ x0: x0 - deep, x1: x1 + into, z0: z1, z1: z1 + deep },
		{ x0: x0 - deep, x1: x0, z0: z0 - deep, z1: z1 + deep },
		{ x0: x0 - deep, x1: x1 + into, z0: z0 - deep, z1: z0 }
	];
})();
export const KEEP_TALL = 60;

/** What stands in the yard, from its mouth: how far west of it, how far north, the kit's item and its turn. */
const STORES: readonly (readonly [number, number, ItemRef, number])[] = [
	// Beside the pilot as a run starts: something to be behind.
	[34, 5.2, 'breakprops/crate-large', 0.12],
	[34.1, 6.5, 'breakprops/crate-large', -0.06],
	[33.8, 7.9, 'breakprops/crate-long', 1.5],
	[36.4, -6, 'breakprops/crate-large', 0.1],
	[36.2, -7.3, 'breakprops/crate', 0.05],
	// More of them between there and the mouth, off to either side of the way through.
	[25, -11, 'breakprops/crate-large', 0.4],
	[23.6, -11.4, 'breakprops/crate-large', 0.1],
	[24.5, -12.7, 'breakprops/crate', 0.8],
	[22, 13, 'breakprops/crate-large', 0.2],
	[20.6, 13.3, 'breakprops/crate-long', -0.1],
	[21.2, 15, 'breakprops/crate-large', 0.5],
	[13, -15, 'breakprops/crate-large', 1.4],
	[12, -13.6, 'breakprops/crate', 0.2],
	[9, 16, 'breakprops/crate-large', 0.3],
	[10.5, 16.8, 'breakprops/crate-long', 0.1],
	// Along the fence.
	[49, 20, 'breakprops/crate-large', 0.04],
	[49, 18.6, 'breakprops/crate', 0.1],
	[48.6, -18, 'breakprops/crate-large', 0.7],
	[49.2, -19.6, 'breakprops/crate-long', 1.5],
	[30, 27, 'breakprops/crate-long', 0.05],
	[28, 27.1, 'breakprops/crate-large', 0.2],
	[29, -27, 'breakprops/pallet', 0.1],
	[42, -27.2, 'street/fence', 0],
	[39.9, -26.9, 'street/fence', 0.1]
];

/** The yard's things as the kits draw them and the world stands them. */
export const yardStores = (): Placement[] =>
	STORES.map(([west, north, item, yaw]) => ({
		item,
		x: YARD_MOUTH.x - west,
		y: 0,
		z: YARD_MOUTH.z + north,
		yaw,
		scale: 1,
		prop: -1
	}));

/** Where the pilot starts in the yard (their soles), facing the mesa. */
export const YARD_START: Spot = { x: YARD_MOUTH.x - YARD.start, z: YARD_MOUTH.z + 1.5 };

// ---- The rocks ----

/** One of the rocks that shut the town's mouth: its middle and reach in the mesa's own frame, and when it comes down. */
export interface Boulder {
	readonly box: Box;
	/** After the first of them (ms). */
	readonly after: number;
	/** How far up it hangs, in the rock over the mouth (m). */
	readonly up: number;
}

const BOULDERS: readonly (readonly [number, number, number, number, number, number])[] = [
	// x, z, reach along x, along z, its top's height, after (ms).
	[-1.6, -2.9, 4.2, 2.9, 4.3, 0],
	[-1.9, 2.5, 4.4, 3.2, 4.9, 170],
	[-3.4, -0.4, 3.4, 3.2, 6.8, 330],
	[-2.8, -3.2, 3.2, 2.6, 6.9, 470],
	[-2.9, 3.2, 3.2, 2.6, 6.9, 560],
	[2.3, -0.7, 2.3, 1.9, 2.3, 700],
	[2.4, 3.6, 1.8, 1.5, 1.6, 820],
	[1.9, -4.8, 1.7, 1.4, 1.9, 900]
];

/** How the rocks fall: how long after the last of the ride is out, and under what gravity (m/s²). */
export const ROCKFALL = {
	waitMs: 2500,
	gravity: 22,
	/** Nobody, and no Cyclone, is nearer the mouth than this when they do (m, its own x). */
	clear: 12,
	/** Further than this from the mouth they are not felt (m). */
	felt: 260
} as const;

/** How deep a rock is bedded in the ground at rest (m). */
export const SUNK = 0.6;

/** The rocks, where they come to rest. */
export function boulders(): Boulder[] {
	const o = MESA_AT.town;
	return BOULDERS.map(([x, z, rx, rz, top, after], k) => {
		const n = 6;
		const ring = Array.from({ length: n }, (_, i): Spot => {
			const a = ((i + 0.35 * Math.sin(3 * k + 2 * i)) / n) * Math.PI * 2;
			return { x: x + Math.cos(a) * rx, z: z + Math.sin(a) * rz };
		});
		const planes = sides(ring, 0.12);
		// A broken top, aslant.
		const [tx, tz] = [0.22 * Math.sin(k * 2.1), 0.22 * Math.cos(k * 1.7)];
		planes.push({ x: tx, y: 1, z: tz, at: top + tx * x + tz * z });
		return {
			box: hull(o, planes, [-SUNK, top + 1], boundsOf(ring)),
			after,
			up: 9 + 0.6 * (k % 3)
		};
	});
}

/** How far over its resting place a boulder is, `ms` after the first came loose. */
export function boulderUp({ after, up }: Boulder, ms: number): number {
	const t = Math.max(ms - after, 0) / 1000;
	return Math.max(up - (ROCKFALL.gravity * t * t) / 2, 0);
}

/** How long until the last of them is down (ms). */
export const FALL_MS = 1900;

/** The mesa of a place: whether the yard is laid on its far side. */
export interface Mesa {
	readonly yard: boolean;
}

/** Whether a solid reaching `r` round (x, z) would stand in the mesa by the town or before its mouth. */
export function atMesa(x: number, z: number, r: number): boolean {
	const p = inMesa('town', x, z);
	const { x0, x1, z0, z1 } = boundsOf(OUTLINE.town);
	const rock = p.x + r > x0 - 4 && p.x - r < x1 + 4 && p.z + r > z0 - 4 && p.z - r < z1 + 4;
	return rock || (p.x + r > 0 && p.x - r < 46 && Math.abs(p.z) - r < 12);
}

/** `?at=yard`: a run that starts in the yard. `?at=mouth` (capture only): just inside the tunnel's end, on the way out. */
export function pickMesaStart(search: string): 'yard' | 'mouth' | null {
	const at = new URLSearchParams(search).get('at')?.trim().toLowerCase();
	return at === 'yard' || at === 'mouth' ? at : null;
}
