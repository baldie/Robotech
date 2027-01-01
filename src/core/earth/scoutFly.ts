/**
 * The Invid Scout's flight (#3301). David, with a frame of the show: they "can
 * fly just very slowly and for short periods of time", on "a large bright pink
 * ball of thrust coming from their back".
 *
 * By Decision 0021 this is an ability and what it costs, and no rule for when
 * to use it:
 *
 * - **What it can do.** Take off from where it stands, go straight to a spot it
 *   can stand on, over whatever is between, and land: on the ground, or on a
 *   house's roof, where it then gets about as it does on the ground.
 * - **What that costs.** The ball swells before its feet leave the ground, it is
 *   slower in the air than on its feet, it can stay up only so long, and then
 *   has to rest before it can again. It knows all four.
 * - **How it chooses** (`flightTo`). It reckons how soon it would be where it is
 *   going (./scout: always something it knows) by walking, and by flying part of
 *   the way, and takes the sooner. A place it could not walk to it is never at by
 *   walking, so that is what its flying is mostly for.
 *
 * It sets off only for a spot it can reach in the time it has (`flightMs` is the
 * most a flight can take), and looks at that spot again all the way: when a house
 * goes, or another is in its place, it comes down on what is there now.
 *
 * Engine-free, nothing random, on the fixed tick. Taste call (taste:pacing): every
 * number in FLY is the builder's guess, not yet seen by David.
 */
import { PROP_SOLIDS } from '../city/solids';
import type { CityLayout, Rect } from '../city/layout';
import { roofRooms } from '../city/roofRooms';
import { officeAcRect } from './officeStair';
import { localTop } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import { clamp, type Vec3 } from '../math';
import type { Alert } from '../guide/alert';
import { LAYER } from '../world/layers';
import { isGone, type World, type WorldBox } from '../world/world';
import {
	EDGE_WIDE,
	downOf,
	enters,
	grown,
	inside,
	misses,
	OPEN_GROUND,
	openFloor,
	openGroundOf,
	planGrid,
	planShape,
	rectShape,
	shapeRect,
	STANDS,
	type Bulk,
	type OpenGround,
	type PlanGrid,
	type Reach,
	type Shape,
	type Spot,
	type Standing
} from './openGround';
import { lookAt, markOf, standsAlone, wentSince, type TownMark } from './townMark';

export const FLY = {
	/** m/s along: a sprinting pilot (8.5) leaves it behind, and its own walk (5.5 on its rounds) is quicker. */
	speed: 5,
	/** m/s up, and down. */
	climb: 4.5,
	sink: 3.5,
	/** m/s² it gathers and loses speed by, along and up or down. */
	accel: 6,
	/** The ball swells this long before its feet leave the ground, and takes this long to go out once they are down, ms. */
	swellMs: 700,
	outMs: 400,
	/** The longest it can stay up, ms: onto any house of the town, or over a low one. */
	longestMs: 9000,
	/** From landing until it can take off again, ms. */
	restMs: 8000,
	/** What a flight is worth to it besides the time it takes, as so many seconds: it has none left after. */
	dear: 3,
	/** It clears what it goes over by this, m. */
	clear: 1.2,
	/** Its legs go out straight behind it in this long, ms, and come down under it over the last this far to where it lands, m: they swing through under it, so it needs the height. */
	legsMs: 1200,
	feet: 2.5,
	/** m/s² it falls by, killed in the air. */
	fall: 20,
	/** Coming down to the ground at somebody it sees, it lets go this far up (m) and drops, and lands hard (#3421). */
	letGo: 2.2
} as const;

const ROOF = {
	/** On a roof its middle keeps this far in from the edge, and off what stands up there (m). */
	edge: 2,
	body: 2,
	/** A parapet or a rail stands no higher than this over it (m). */
	rim: 1.2,
	/** Spots tried for room to stand are this far apart (m). */
	grid: 1.5,
	/** Level on a home's steep slants (#2912), it stands as high as the highest of them this far round its middle (m). */
	feet: 1.4
} as const;
/** A tree's crown reaches further than its trunk's box: this much out, and up (m). */
const CROWN = { out: 1.4, up: 1, from: 3 } as const;

/** Where it makes for: a spot on a roof (the building's id), or on the ground. */
export interface Landing extends Spot {
	readonly roof?: number;
}

/** A flight, from the ball beginning to swell to it going out. */
export interface Flight {
	/** Its ball swelling, its feet still down; up; or down, its ball going out. */
	readonly phase: 'swell' | 'air' | 'out';
	/** Ms into the phase. */
	readonly ms: number;
	readonly to: Landing;
	/** m/s up. */
	readonly vy: number;
	/** How far out straight behind it its legs are, 0 (under it) to 1. */
	readonly legs: number;
	/** It has let go, and drops the last of the way (#3421). */
	readonly drops?: true;
	/** It is one of a wave coming down out of the sky (#3431, ./skyfall): ms until it lands. */
	readonly sky?: {
		readonly leftMs: number;
		/** It set out from the hive's crown (#4365, ./hive `HIVE.launch`): up first, then over. */
		readonly rises?: true;
	};
}

/** A roof to get about on: how high it stands on it, and the roof itself, which a slant puts lower. */
export interface Roof extends OpenGround {
	surface(x: number, z: number): number;
}

/** A town as one that flies has it. */
export interface Sky {
	readonly ground: OpenGround;
	/** What it gets about on up on a building's roof; null where there is no room to stand, or no roof any more. */
	roof(id: number): Roof | null;
	/** The highest thing it would be over, or in, on a straight line from `a` to `b`. */
	over(a: Spot, b: Spot): number;
	/** All that `over` counts but the ground. */
	readonly solids: readonly Solid[];
	/** The building whose roof somebody at `p` is on or over; undefined for the ground. */
	roofUnder(p: Vec3): number | undefined;
}

/**
 * `alert` with whom it sees put on the ground they are over while they are `aloft` (#4220): as high
 * as a low eave is not on the roof, and where they are lost sight of is where it looks for them,
 * and where one that leads the rest sends them (#4260).
 */
export function placed(
	alert: Alert,
	quarry: { readonly position: Vec3; readonly aloft?: true } | null,
	{ ground }: Pick<Sky, 'ground'>
): Alert {
	if (!quarry?.aloft || alert.at !== quarry.position) return alert;
	const { x, z } = quarry.position;
	return { ...alert, at: { x, y: ground.height(x, z), z } };
}

/** How big its ball of thrust is, 0 (out) to 1. */
export function thrustOf(f: Flight | undefined): number {
	if (!f) return 0;
	if (f.phase === 'swell') return clamp(f.ms / FLY.swellMs, 0, 1);
	return f.phase === 'air' ? 1 : clamp(1 - f.ms / FLY.outMs, 0, 1);
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const lerp = (a: Spot, b: Spot, k: number): Spot => ({
	x: a.x + (b.x - a.x) * k,
	z: a.z + (b.z - a.z) * k
});

/** What it could run into in the air: a shape on plan as far off as its body reaches, and its top. */
export interface Solid {
	readonly shape: Shape;
	readonly top: number;
}

/** A solid, and the rect it is filed under. */
interface Filed extends Solid {
	readonly rect: Rect;
}
const filed = (shape: Shape, top: number): Filed => ({ shape, top, rect: shapeRect(shape) });

/** What a box was worked out from, and the solid it made. */
interface FiledBox {
	readonly reach: ReturnType<typeof reachOf>;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly solid: Filed;
}
/** Each box's solid, by how far off a body keeps. */
const filedBoxes = new Map<number, WeakMap<WorldBox, FiledBox>>();

/**
 * What `e` is in the air to a body that keeps `body` off, worked out once while it stands
 * where it is (#3999): a sky is made again whenever anything in the town breaks, and all but
 * that one of its thousands of boxes are as they were. One that has moved (a house coming
 * down, a garage door) is worked out again. Null for the place's own edge.
 */
function solidOf(e: WorldBox, body: number): Filed | null {
	const { box, layers, building, plan } = e;
	// The same one until its size or turn changes (collision/reach).
	const r = reachOf(box);
	if (r.x > EDGE_WIDE || r.z > EDGE_WIDE) return null;
	const { x, y, z } = box.center;
	let kept = filedBoxes.get(body);
	if (!kept) filedBoxes.set(body, (kept = new WeakMap()));
	const had = kept.get(e);
	if (had && had.reach === r && had.x === x && had.y === y && had.z === z) return had.solid;
	const crown = !!(layers & LAYER.POST) && r.y * 2 > CROWN.from;
	const by = body + (crown ? CROWN.out : 0);
	const top = y + r.y + (crown ? CROWN.up : 0) + (building === undefined ? 0 : ROOF.rim);
	const rect = { x0: x - r.x, x1: x + r.x, z0: z - r.z, z1: z + r.z };
	const solid = filed(plan ? planShape(plan, by) : rectShape(grown(rect, by)), top);
	kept.set(e, { reach: r, x, y, z, solid });
	return solid;
}

/** A sky that props can be taken out of (#4470). */
interface LaidSky {
	readonly sky: Sky;
	/**
	 * The sky as it would be made over `ground` without `went`, each of them a box it was made with
	 * that `standsAlone`. The roofs are the same ones: no prop of the street's is on them. This one
	 * is left as it is.
	 */
	without(went: readonly WorldBox[], ground: OpenGround): LaidSky;
}

function makeSky(
	layout: CityLayout,
	world: World,
	ground: OpenGround,
	down: ReadonlySet<number>,
	body: number,
	by: Bulk
): LaidSky {
	/** On a roof it keeps so much further than a Scout from the edge and what stands there (m). */
	const wider = by.body - OPEN_GROUND.body;
	const boxes = world.boxes.filter((e) => !isGone(world, e));
	const solids: Filed[] = [];
	/** Where in them each prop's is. */
	const solidAt = new Map<WorldBox, number>();
	for (const e of boxes) {
		if (!(e.layers & STANDS)) continue;
		if (e.building !== undefined && down.has(e.building)) continue;
		const solid = solidOf(e, body);
		if (!solid) continue;
		if (e.placement) solidAt.set(e, solids.length);
		solids.push(solid);
	}
	// What stands on each roof, which is in no box of the world's: the stair's head, tanks, aerials.
	const onRoofs = roofThings(layout);
	onRoofs.forEach((things, id) => {
		if (!down.has(id))
			for (const t of things)
				solids.push(filed(rectShape(grown(t, ROOF.body + body - OPEN_GROUND.body)), t.top));
	});

	const roofs = new Map<number, Roof | null>();
	const roof = (id: number): Roof | null => {
		if (down.has(id)) return null;
		let made = roofs.get(id);
		if (made === undefined) {
			// Made of its boxes as they stand now, so a move since is seen (`wentSince`).
			lookAt(world);
			roofs.set(
				id,
				(made = roofFloor(
					boxes.filter((e) => e.building === id && !!(e.layers & LAYER.BUILDING)).map((e) => e.box),
					onRoofs[id] ?? [],
					!!layout.buildings[id]?.prefab,
					wider,
					!!layout.buildings[id]?.prefab?.whole
				))
			);
		}
		return made;
	};
	const about: number[] = [];
	for (const { rect: r } of solids) about.push(r.x0, r.x1, r.z0, r.z1);
	const laid = (
		ground: OpenGround,
		solidGrid: PlanGrid<Filed>,
		gone: ReadonlySet<number>
	): LaidSky => ({
		sky: skyOver(
			layout,
			ground,
			roof,
			gone.size ? solids.filter((_, k) => !gone.has(k)) : solids,
			solidGrid,
			about
		),
		without(went, ground) {
			const at = went.flatMap((e) => solidAt.get(e) ?? []);
			return laid(ground, at.length ? solidGrid.without(at) : solidGrid, new Set([...gone, ...at]));
		}
	});
	return laid(
		ground,
		planGrid(solids, (s) => s.rect),
		new Set()
	);
}

function skyOver(
	layout: CityLayout,
	ground: OpenGround,
	roof: Sky['roof'],
	solids: readonly Solid[],
	solidGrid: PlanGrid<Solid>,
	/** The rect of each solid in the grid, by its index there, one after another (./openGround `misses`). */
	about: readonly number[]
): Sky {
	return {
		ground,
		roof,
		solids,
		over(a, b) {
			const d = apart(a, b);
			let top = -Infinity;
			for (let k = 0, n = Math.ceil(d / 2); k <= n; k++) {
				const p = lerp(a, b, n ? k / n : 0);
				top = Math.max(top, ground.height(p.x, p.z));
			}
			solidGrid.inRect(
				Math.min(a.x, b.x),
				Math.max(a.x, b.x),
				Math.min(a.z, b.z),
				Math.max(a.z, b.z),
				(s, k) => {
					if (
						s.top > top &&
						!misses(about, k * 4, a, b) &&
						(inside(s.shape, a) ||
							inside(s.shape, b) ||
							(d > 1e-6 && enters(s.shape, a, b) !== null))
					)
						top = s.top;
				}
			);
			return top;
		},
		roofUnder({ x, y, z }) {
			const id = layout.buildings.findIndex(
				({ lot }) => x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1
			);
			const on = id < 0 ? null : roof(id);
			return on && y > on.surface(x, z) - 1 ? id : undefined;
		}
	};
}

const onRoofsOf = new WeakMap<CityLayout, readonly (readonly Standing[])[]>();

/** What stands on each building's roof, by the building: found once, as it goes only with its house. */
function roofThings(layout: CityLayout): readonly (readonly Standing[])[] {
	let found = onRoofsOf.get(layout);
	if (!found) onRoofsOf.set(layout, (found = findRoofThings(layout)));
	return found;
}
function findRoofThings(layout: CityLayout): Standing[][] {
	const out: Standing[][] = layout.buildings.map(() => []);
	for (const { building, x0, x1, z0, z1, y1 } of roofRooms(layout))
		out[building]!.push({ x0, x1, z0, z1, top: y1 });
	const ac = officeAcRect(layout);
	if (ac) out[ac.building]?.push({ x0: ac.x0, x1: ac.x1, z0: ac.z0, z1: ac.z1, top: ac.top });
	for (const p of layout.props) {
		const rule = PROP_SOLIDS[p.kind];
		if (rule.by !== 'roof') continue;
		const id = layout.buildings.findIndex(
			({ lot }) => p.x > lot.x0 && p.x < lot.x1 && p.z > lot.z0 && p.z < lot.z1
		);
		if (id < 0) continue;
		for (const b of rule.shape(p)) {
			const r = reachOf(b);
			const { x, y, z } = b.center;
			out[id]!.push({ x0: x - r.x, x1: x + r.x, z0: z - r.z, z1: z + r.z, top: y + r.y });
		}
	}
	return out;
}

/** The top of `parts` (a building's boxes) to get about on, with `standing` on it. Null where there is no room to. */
function roofFloor(
	parts: readonly World['boxes'][number]['box'][],
	standing: readonly Standing[],
	/** A pre-built home (#2912): its roof is the slants either side of its ridge, and nothing under a hole. */
	home = false,
	wider = 0,
	/** A gas station that stands whole (#4345): its roof is its canopy, level, and by far its widest box. */
	level = false
): Roof | null {
	const topOf = (b: (typeof parts)[number]) => b.center.y + b.half.y;
	const highest = (of: typeof parts) => [...of].sort((a, b) => topOf(b) - topOf(a))[0];
	const wide = (b: (typeof parts)[number]) => b.half.x * b.half.z;
	const widest = (of: typeof parts) => [...of].sort((a, b) => wide(b) - wide(a));
	const slants = level ? widest(parts).slice(0, 1) : home ? parts.filter((b) => b.slope) : [];
	const top = highest(home ? slants : parts);
	if (!top) return null;
	if (home) {
		// Its walls, by far its widest box, stand higher than what is left of a roof that has gone.
		const [walls] = widest(parts.filter((b) => !b.slope));
		if (walls && topOf(walls) > topOf(top)) return null;
		// What is higher than its ridge is a chimney (#3494): it goes round that.
		standing = [
			...standing,
			...parts
				.filter((b) => topOf(b) > topOf(top))
				.map((b): Standing => {
					const r = reachOf(b);
					const { x, z } = b.center;
					return { x0: x - r.x, x1: x + r.x, z0: z - r.z, z1: z + r.z, top: topOf(b) };
				})
		];
	} else slants.push(top);
	const rects = slants.map((b): Rect => {
		const r = reachOf(b);
		const { x, z } = b.center;
		return { x0: x - r.x, x1: x + r.x, z0: z - r.z, z1: z + r.z };
	});
	const bounds = grown(
		{
			x0: Math.min(...rects.map((r) => r.x0)),
			x1: Math.max(...rects.map((r) => r.x1)),
			z0: Math.min(...rects.map((r) => r.z0)),
			z1: Math.max(...rects.map((r) => r.z1))
		},
		-ROOF.edge - wider
	);
	const body = ROOF.body + wider;
	// Past every slant, over a hole in them or a corner, it is as the nearest one's edge.
	const surface = (x: number, z: number) => {
		let near = Infinity;
		let y = 0;
		slants.forEach((b, k) => {
			const r = rects[k]!;
			const p = home ? { x: clamp(x, r.x0, r.x1), z: clamp(z, r.z0, r.z1) } : { x, z };
			const off = apart(p, { x, z });
			const at = b.center.y + localTop(b, p.x - b.center.x, p.z - b.center.z);
			if (off < near - 1e-6 || (off < near + 1e-6 && at > y)) [near, y] = [off, at];
		});
		return y;
	};
	const { feet } = ROOF;
	const height = home
		? (x: number, z: number) =>
				Math.max(
					...[-feet, 0, feet].flatMap((dx) => [-feet, 0, feet].map((dz) => surface(x + dx, z + dz)))
				)
		: surface;
	const floor = openFloor({ bounds, body, standing, height });
	const taken = standing.map((s) => rectShape(grown(s, body)));
	const stands = (p: Spot) =>
		p.x >= bounds.x0 &&
		p.x <= bounds.x1 &&
		p.z >= bounds.z0 &&
		p.z <= bounds.z1 &&
		!taken.some((s) => inside(s, p));
	// It lands on a slant and makes for one; stepping over the corner between two, it is let.
	const lands = (p: Spot) =>
		stands(p) &&
		(!home || rects.some((r) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1));
	const spots: Spot[] = [];
	for (let x = bounds.x0; x <= bounds.x1; x += ROOF.grid)
		for (let z = bounds.z0; z <= bounds.z1; z += ROOF.grid)
			if (lands({ x, z })) spots.push({ x, z });
	if (!spots.length) return null;
	// Never pushed over the edge by what stands near it.
	const kept = (put: OpenGround['out'], fits: (p: Spot) => boolean) => (p: Spot, reach?: Reach) => {
		const q = put(p, reach);
		if (fits(q)) return q;
		return spots.reduce((a, b) => (apart(b, p) < apart(a, p) ? b : a));
	};
	return { ...floor, surface, free: kept(floor.free, lands), out: kept(floor.out, stands) };
}

interface KeptSky {
	readonly mark: TownMark;
	readonly laid: LaidSky;
}
/** The last sky made of each world, by whose ground it is over and how far off a body keeps. */
const made = new WeakMap<Bulk, WeakMap<World, Map<number, KeptSky>>>();

/** `world`'s sky as the town stands now: made again when its ground is, or, where only props have gone, those taken out of it (#4470). */
export function skyOf(
	layout: CityLayout,
	world: World,
	fallen: (building: number) => boolean = () => false,
	/** How far off what stands its middle keeps (m): a Scout's, or a bigger one's (#3432). */
	body: number = OPEN_GROUND.body,
	/** Whose ground and roofs it gets about on (#4289): a Scout's, unless it says. */
	by: Bulk = OPEN_GROUND
): Sky {
	const ground = openGroundOf(layout, world, fallen, by);
	let worlds = made.get(by);
	if (!worlds) made.set(by, (worlds = new WeakMap()));
	let skies = worlds.get(world);
	if (!skies) worlds.set(world, (skies = new Map()));
	const kept = skies.get(body);
	if (kept?.laid.sky.ground === ground) return kept.laid.sky;
	const mark = markOf(world, downOf(layout, fallen));
	const went = kept && wentSince(world, kept.mark, mark);
	const laid = went?.every(standsAlone)
		? kept!.laid.without(went, ground)
		: makeSky(layout, world, ground, new Set(mark.down), body, by);
	skies.set(body, { mark, laid });
	return laid.sky;
}

/** What it stands on at `to`. */
const floorAt = (sky: Sky, { roof }: Landing): OpenGround =>
	(roof === undefined ? null : sky.roof(roof)) ?? sky.ground;
export const heightAt = (sky: Sky, to: Landing): number => floorAt(sky, to).height(to.x, to.z);

/** Flight speed, climb, clearance and limits: `FLY` for Scouts, or a bigger Invid's own (#3732). */
export type FlyTuning = Readonly<
	Record<
		| 'speed'
		| 'climb'
		| 'sink'
		| 'accel'
		| 'clear'
		| 'longestMs'
		| 'feet'
		| 'legsMs'
		| 'letGo'
		| 'fall',
		number
	>
>;

/** The most a flight from `from` to `to` can take in the air, ms: up, then along, then down, one after another. */
export function flightMs(sky: Sky, from: Vec3, to: Landing, t: FlyTuning = FLY): number {
	const { climb, sink, speed, accel, clear } = t;
	const end = heightAt(sky, to);
	const top = Math.max(from.y, end, sky.over(from, to)) + clear;
	const rise = (top - from.y) / climb + climb / accel;
	const along = apart(from, to) / speed + speed / accel;
	const down = (top - end) / sink + sink / accel;
	return (rise + along + down) * 1000;
}

/** Whether nothing hangs over it at `p`, on `on`, so it can go straight up. */
export const skyOpen = (sky: Sky, p: Spot, on: Landing['roof']): boolean =>
	on !== undefined || sky.over(p, p) <= sky.ground.height(p.x, p.z) + OPEN_GROUND.climb;

/** Whom it keeps clear of as it lands: others, by where they are or are about to be, each by so much. */
export interface Taken extends Vec3 {
	readonly by: number;
	/** Another's own place to stand: how far it still is from it (m), 0 once it is on it. Whoever is nearer theirs keeps it (#4346). */
	readonly left?: number;
}

/** Whether `t` is in the way of one standing at `p`, `y` up. */
const blocks = (t: Taken, p: Spot, y: number): boolean =>
	Math.abs(t.y - y) <= 3 && apart(t, p) < t.by - 1e-6;

/** The spot nearest `to` it can land on with nobody there; null where there is none. */
export function roomAt(sky: Sky, to: Landing, taken: readonly Taken[]): Landing | null {
	const floor = floorAt(sky, to);
	const free = (p: Spot) => {
		const y = floor.height(p.x, p.z);
		return !taken.some((t) => blocks(t, p, y));
	};
	if (free(to)) return to;
	let best: Landing | null = null;
	for (const off of [2, 4, 6, 8])
		for (let k = 0; k < 12; k++) {
			const a = (k / 12) * 2 * Math.PI;
			const p = floor.free({ x: to.x + Math.sin(a) * off, z: to.z + Math.cos(a) * off });
			if (free(p) && (!best || apart(p, to) < apart(best, to))) best = { ...to, ...p };
		}
	return best;
}

/** Where it is going, and all it needs to weigh a flight there. */
export interface Trip {
	readonly here: Vec3;
	/** The roof it is on. */
	readonly on?: number | undefined;
	readonly goal: Landing;
	/** The way it would walk toward that from here, and how fast it goes (m/s). */
	readonly way: readonly Spot[];
	readonly pace: number;
	readonly taken: readonly Taken[];
}

const FIXED = (FLY.swellMs + FLY.outMs) / 1000 + FLY.dear;
/** Metres short of where it is going, as seconds: any way that gets it there beats any that does not. */
const SHORT = 60;
const lengthOf = (from: Spot, way: readonly Spot[]) =>
	way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : from), 0);

/**
 * The flight that gets it there soonest: where along its way it would take off
 * (its walk there comes first), and where it would land. Null when it is as soon
 * there on its feet.
 */
export function flightTo(sky: Sky, trip: Trip): { from: Spot; to: Landing } | null {
	const { here, on, goal, way, pace, taken } = trip;
	const walks = on === goal.roof;
	const quick = Math.max(pace, FLY.speed);
	const long = lengthOf(here, way);
	// No flight saves more than the walk goes round.
	if (walks && (long - apart(here, goal)) / quick < FIXED) return null;
	let best: { from: Spot; to: Landing } | null = null;
	let least = walks ? long / pace : Infinity;
	const stops: Spot[] = [here, ...way];
	const weigh = (from: Spot, before: number, to: Landing, after: number) => {
		if (!skyOpen(sky, from, on)) return;
		const y = floorAt(sky, on === undefined ? from : { ...from, roof: on }).height(from.x, from.z);
		const at = { x: from.x, y, z: from.z };
		// Never sooner than the straight line, so most are done with here.
		if ((before + after) / pace + FIXED + apart(from, to) / FLY.speed >= least) return;
		const spot = roomAt(sky, to, taken);
		if (!spot) return;
		const ms = flightMs(sky, at, spot);
		if (ms > FLY.longestMs) return;
		const s = (before + after) / pace + FIXED + ms / 1000;
		if (s >= least) return;
		least = s;
		best = { from, to: spot };
	};
	if (walks) {
		// Over what it would walk round, from one bend of the way to a later one.
		if (on !== undefined) return null;
		let before = 0;
		stops.forEach((from, i) => {
			if (i) before += apart(from, stops[i - 1]!);
			let along = before;
			for (let j = i + 1; j < stops.length; j++) {
				along += apart(stops[j]!, stops[j - 1]!);
				const saved = (along - before - apart(from, stops[j]!)) / quick;
				if (saved >= FIXED) weigh(from, before, stops[j]!, long - along);
			}
		});
		return best;
	}
	const { ground } = sky;
	const up = goal.roof === undefined ? null : sky.roof(goal.roof);
	const ends = stops.length > 1 ? [here, stops.at(-1)!] : [here];
	for (const from of ends) {
		const before = from === here ? 0 : long;
		if (up && goal.roof !== undefined) {
			const { roof } = goal;
			// Just onto it, or right up to where it is going.
			for (const p of [up.free(from), up.free(goal)])
				weigh(from, before, { ...p, roof }, lengthOf(p, up.way(p, goal)));
		} else weigh(from, before, ground.free(goal), 0);
		if (on === undefined) continue;
		// Off this roof first, and see from there.
		const p = ground.free(from);
		const rest = lengthOf(p, ground.way(p, goal));
		weigh(from, before, p, rest + (up ? SHORT * pace : 0));
	}
	return best;
}

/** One in the air. */
export interface Flier {
	readonly position: Vec3;
	readonly heading: number;
	readonly speed: number;
	readonly flight: Flight;
}

const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);
/** As fast as it can go and still stop in `d` m. */
const stopping = (d: number, by: number) => Math.sqrt(2 * by * Math.max(0, d));

/**
 * One step in the air: along the line to where it lands, as high as everything
 * left on that line needs, and no nearer to any of it than that until it is.
 * `down`: its feet are on it, at `hit` m/s. `pounces`: there is somebody down
 * there it is after, so it drops the last of the way (#3421).
 */
export function flyOn(
	sky: Sky,
	was: Flier,
	taken: readonly Taken[],
	dtMs: number,
	pounces = false,
	t: FlyTuning = FLY
): Flier & { readonly down: boolean; readonly hit: number } {
	const dt = dtMs / 1000;
	const ms = was.flight.ms + dtMs;
	if (was.flight.drops) return dropping(sky, was, ms, dtMs, t);
	const here = was.position;
	const { accel, clear, speed: most } = t;
	// Where it is going may be gone, or somebody's: it comes down on what is there, or beside them.
	let to = was.flight.to;
	if (to.roof !== undefined && !sky.roof(to.roof)) to = { x: to.x, z: to.z };
	const free = floorAt(sky, to).free(to);
	if (apart(free, to) > 0.01) to = { ...to, ...free };
	const room = roomAt(sky, to, taken);
	if (room && room !== to && ms + flightMs(sky, here, room, t) <= t.longestMs) to = room;
	else if (room !== to) {
		// It is another's, who is nearer it: both making for it, they would hold each other off it for
		// good (#4346). It gives way to the next best, or to the ground, however long it has been up.
		const [y, far] = [heightAt(sky, to), apart(here, to)];
		if (taken.some((o) => o.left !== undefined && o.left <= far && blocks(o, to, y)))
			to = room ?? roomAt(sky, sky.ground.free(here), taken) ?? to;
	}

	const left = apart(here, to);
	const [ux, uz] = left > 1e-6 ? [(to.x - here.x) / left, (to.z - here.z) / left] : [0, 0];
	const on = (d: number): Spot => ({ x: here.x + ux * d, z: here.z + uz * d });
	const high = (p: Spot) => here.y >= sky.over(here, p) + clear / 2;
	// Along: only as far as it is already high enough to go.
	const ahead = Math.min(left, (was.speed * was.speed) / (2 * accel) + 0.4);
	const wish = high(on(ahead)) ? Math.min(most, stopping(left, accel)) : 0;
	let speed = eased(was.speed, wish, accel * dt);
	let gone = Math.min(left, Math.max(speed, left < 0.3 && wish > 0 ? 0.3 : 0) * dt);
	if (gone > 0 && !high(on(gone))) speed = gone = 0;
	const at = on(gone);
	const there = left - gone < 0.02;

	// Up or down: over all that is still ahead of it, and at the end of that onto its feet.
	const end = heightAt(sky, to);
	const aim = there ? end : Math.max(end, sky.over(at, to)) + clear;
	const rise = aim - here.y;
	const pull =
		rise > 0
			? Math.min(t.climb, stopping(rise, accel))
			: -Math.min(t.sink, Math.max(0.4, stopping(-rise, accel)));
	const vy = eased(was.flight.vy, pull, accel * 2 * dt);
	const y = rise <= 0 ? Math.max(aim, here.y + vy * dt) : Math.min(aim, here.y + vy * dt);
	const down = there && y <= end + 1e-6;
	const drops = pounces && there && !down && to.roof === undefined && y - end <= t.letGo;
	const out = clamp((left - gone + Math.max(0, y - end)) / t.feet, 0, 1);
	const legs = Math.min(out, eased(was.flight.legs, out, dtMs / t.legsMs));
	return {
		position: { x: at.x, y, z: at.z },
		heading: was.heading,
		speed,
		flight: down
			? { phase: 'out', ms: 0, to, vy: 0, legs: 0 }
			: { phase: 'air', ms, to, vy, legs, ...(drops ? { drops } : {}) },
		down,
		hit: down ? Math.max(0, -vy) : 0
	};
}

/** ...having let go over where it lands (#3421): straight down, faster all the way, its legs coming under it. */
function dropping(
	sky: Sky,
	was: Flier,
	ms: number,
	dtMs: number,
	t: FlyTuning = FLY
): ReturnType<typeof flyOn> {
	const dt = dtMs / 1000;
	const { position: here, heading, flight } = was;
	const vy = flight.vy - t.fall * dt;
	const end = sky.ground.height(here.x, here.z);
	const y = Math.max(end, here.y + vy * dt);
	const down = y <= end + 1e-6;
	const legs = Math.min(flight.legs, clamp((y - end) / t.feet, 0, 1));
	return {
		position: { ...here, y },
		heading,
		speed: 0,
		flight: down
			? { phase: 'out', ms: 0, to: flight.to, vy: 0, legs: 0 }
			: { ...flight, ms, vy, legs },
		down,
		hit: down ? -vy : 0
	};
}

/** One killed in the air, a step further down, at `drop` m/s: onto a roof if it is over one, or clear of the walls to the ground. */
export function dropOn(
	sky: Sky,
	here: Vec3,
	drop: number,
	dtMs: number
): { position: Vec3; drop: number; roof?: number; down: boolean; hit: number } {
	const dt = dtMs / 1000;
	const roof = sky.roofUnder(here);
	const floor = roof === undefined ? sky.ground : sky.roof(roof)!;
	const to = floor.out(here);
	const d = apart(here, to);
	const at = d > 1e-9 ? lerp(here, to, Math.min(1, (6 * dt) / d)) : here;
	// Sliding clear along what it already hit, it gathers no more.
	const slides = drop > 0 && here.y <= floor.height(here.x, here.z) + 1e-6;
	const v = slides ? drop : drop + FLY.fall * dt;
	const end = floor.height(at.x, at.z);
	const y = Math.max(end, here.y - v * dt);
	const down = y <= end && d < 0.02;
	return {
		position: { x: at.x, y, z: at.z },
		drop: down ? 0 : v,
		...(roof === undefined ? {} : { roof }),
		down,
		/** How fast it hit it, m/s. */
		hit: down ? v : 0
	};
}
