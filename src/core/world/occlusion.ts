import { pushOut, rayBox, slopePlane, type Box } from '../collision/proxy';
import { rotateVector, type Vec3 } from '../math';
import { OPEN_BOUNDS } from './bounds';
import { LAYER } from './layers';
import { isGone, type World, type WorldBox } from './world';

/**
 * One ray, one exposure (#971 S2, the audits #964 and #965 step 2). Every
 * round, blast, missile, lock and look asks the same two questions of the
 * same boxes: the biome's one box set (core/world, S1), indexed once on plan.
 *
 * - `ray(o, from, to, use)`: where a line first enters something its use
 *   stops on, or null if it gets through.
 * - `exposure(o, at, target, use)`: how much of a target a blast at `at`
 *   reaches, 0..1, as the share of a few points on it a `ray` gets to.
 *
 * What stops what is one table, `MASKS`, by use. Sight and fire differ only
 * where that table says so (sight passes cars, rounds stop on them), never
 * because two functions in two files read two lists.
 *
 * `?occlusion=off` is the kill switch: the old lists' reach (buildings and
 * decks for the intruder, no wall between a blast and what it hurts, a lock
 * through anything), read through the same calls.
 *
 * Engine-free.
 */

/**
 * A foe's body in a ray's way (#971 S2): not a world layer (it moves), so
 * outside the LAYER bits, passed to `ray` each time as boxes.
 */
export const BODY = 1 << 24;

/** Every use that asks what stops it. A `Record` over these is how a new weapon is made to say. */
export const USES = [
	'enemyRound',
	'enemySight',
	'playerRound',
	'missile',
	'blast',
	'lock'
] as const;
export type Use = (typeof USES)[number];

/**
 * Every weapon, blast and look of the game (#971 S2), and the use whose mask
 * it reads. A `Record` the matrix test (occlusion.matrix.test) iterates, with
 * a case per entry: a new weapon is a compile error there until it is held to
 * the same rule as the rest.
 */
export const WEAPONS = {
	/** The intruder's pulse rounds on the pilot (guide/roam `landing`, death `pilotKiller`). */
	enemyPulsePilot: 'enemyRound',
	/** Its rounds on the machine, flown or parked (`through`, `fireOnMachine`). */
	enemyPulseMachine: 'enemyRound',
	/** Its bursts walked up a wall, and its cannon's shells in flight (`landing`). */
	enemyHavoc: 'enemyRound',
	/** A shell's blast on the machine (`fireOnMachine`). */
	enemyShellOnMachine: 'blast',
	/** A shell's blast on the pilot (`pilotKiller`). */
	enemyShellOnPilot: 'blast',
	/** The Destroid's rounds on the foes (#927, run.ts `strike`). */
	beaconShell: 'blast',
	/** The gun pod's rounds (gun `aimAt`). */
	gunPod: 'playerRound',
	/** A homing micro-missile's flight (missile `stepMissiles`). */
	homingMissile: 'missile',
	/** The dumbfire's flight. */
	dumbfireFlight: 'missile',
	/** Its blast on the foes (dumbfire `blastHits`). */
	dumbfireBlast: 'blast',
	/** Its blast on the player's machine (`backblast`). */
	dumbfireBackblast: 'blast',
	/** Its blast on the pilot on foot (`blastKillsPilot`). */
	dumbfireOnPilot: 'blast',
	/** The intruder's eyes (guide/alert `sees`). */
	enemySight: 'enemySight',
	/** The player's lock and which foe is off the nose (run.ts `missileTarget`, `pickFoe`). */
	lock: 'lock'
} as const satisfies Record<string, Use>;
export type Weapon = keyof typeof WEAPONS;

/** Which layers stop a use: any bit of `stop`, none of `pass`. */
export interface Mask {
	readonly stop: number;
	/** Bits that let a box through even when it has a `stop` bit: the air over a footbridge (RAILS). */
	readonly pass: number;
}

/** The city's built things a round or a look runs into. */
const BUILT = LAYER.BUILDING | LAYER.DECK | LAYER.STRUCTURE | LAYER.HOLD_DRESS | LAYER.HOLD;

/**
 * What stops each use (#971 S2), the one table. Glass is part of every
 * building box: rounds stop on it (and break it as an effect), and the
 * intruder's eyes see in through its windows by city/windowSight, which reads
 * the building `to` stands in on top of this.
 */
export const MASKS: { readonly [U in Use]: Mask } = {
	/** The intruder's rounds and shells: every built thing, every car, the hull, other foes. */
	enemyRound: { stop: BUILT | LAYER.CAR | LAYER.HULL | BODY, pass: LAYER.RAILS },
	/** Its eyes: every built thing and the hull. Not a car: too small to hide behind (#941). */
	enemySight: { stop: BUILT | LAYER.HULL, pass: LAYER.RAILS },
	/**
	 * The player's gun: every built thing and the sealed hull. Not a car while
	 * the street breaks (#413): the craft runs them over, and its rounds fly
	 * the street the same way.
	 */
	playerRound: { stop: BUILT | LAYER.HULL, pass: LAYER.RAILS },
	/** The player's missiles: what the gun stops on, and the cars they burst on (#224). */
	missile: { stop: BUILT | LAYER.CAR | LAYER.HULL, pass: LAYER.RAILS },
	/** A blast's reach to what it hurts: walls, decks and floors shield; a car does not. */
	blast: { stop: BUILT | LAYER.HULL, pass: LAYER.RAILS },
	/** A lock and the choice of which foe is off the nose: only what the player could see. */
	lock: { stop: BUILT | LAYER.HULL, pass: LAYER.RAILS }
};

/**
 * `?occlusion=off` (#971 S2): each use as it reached before S2. The intruder's
 * rounds and eyes read buildings and decks only; the player's gun and missiles
 * their old box lists (the city's solids; nothing in space); blasts and locks
 * passed everything.
 */
export const LEGACY_MASKS: { readonly [U in Use]: Mask } = {
	enemyRound: { stop: LAYER.BUILDING | LAYER.DECK, pass: 0 },
	enemySight: { stop: LAYER.BUILDING | LAYER.DECK, pass: 0 },
	playerRound: { stop: BUILT & ~LAYER.DECK, pass: 0 },
	missile: { stop: (BUILT & ~LAYER.DECK) | LAYER.CAR, pass: 0 },
	blast: { stop: 0, pass: 0 },
	lock: { stop: 0, pass: 0 }
};

/** A biome's boxes indexed on plan, for `ray` and `exposure`. */
export interface Occluders {
	readonly world: World;
	/** The masks it reads: `MASKS`, or `LEGACY_MASKS` with `?occlusion=off`. */
	readonly masks: { readonly [U in Use]: Mask };
	/** Box indices by `CELL` m cell of their footprint. */
	readonly grid: ReadonlyMap<number, readonly number[]>;
	/**
	 * How low and high each box with cuts reaches (#2878: the SDF-1's thousands
	 * of plates stand over one another, 6 km high, and never move), so a ray
	 * passes over those out of its height. Any other box is always tested: 0..0
	 * is never read for it.
	 */
	readonly low: Float64Array;
	readonly high: Float64Array;
	/** Boxes too wide for the grid (the hold's slabs): tested by every ray. */
	readonly wide: readonly number[];
}

/** Where a ray first entered something. */
export interface RayHit {
	/** 0..1 along from→to. */
	readonly t: number;
	/** Metres from `from`. */
	readonly distance: number;
	readonly point: Vec3;
	/** The layers of what it hit (BODY for a foe's body). */
	readonly layers: number;
	/** The world box it hit; null for a body. */
	readonly entry: WorldBox | null;
	/** The body's box it hit, when it hit one. */
	readonly body?: Box;
}

export interface RayOptions {
	/** Foes' bodies, met when the use's mask holds BODY. */
	readonly bodies?: readonly Box[];
	/** Metres short of `to` it stops looking: what is at the far end does not hide itself. */
	readonly short?: number;
	/** A box this says to skip is no obstacle this once (a look into the building `to` stands in). */
	readonly skip?: (e: WorldBox) => boolean;
}

const CELL = 32;
/** A box wider than this many cells on either axis is tested by every ray, not gridded. */
const WIDE_CELLS = 24;
const cellOf = (v: number) => Math.floor(v / CELL);
const key = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);

/** The occluders of `world`; with `legacy` (`?occlusion=off`) they read `LEGACY_MASKS`. */
export function occluders(world: World, { legacy = false }: { legacy?: boolean } = {}): Occluders {
	const grid = new Map<number, number[]>();
	const wide: number[] = [];
	const low = new Float64Array(world.boxes.length);
	const high = new Float64Array(world.boxes.length);
	world.boxes.forEach((e, k) => {
		const b = e.box;
		if (b.cuts) {
			const ey = reach(b, 'y');
			low[k] = b.center.y - ey - 1e-6;
			high[k] = b.center.y + ey + 1e-6;
		}
		const ex = reach(b, 'x');
		const ez = reach(b, 'z');
		const x0 = cellOf(b.center.x - ex);
		const x1 = cellOf(b.center.x + ex);
		const z0 = cellOf(b.center.z - ez);
		const z1 = cellOf(b.center.z + ez);
		if (x1 - x0 > WIDE_CELLS || z1 - z0 > WIDE_CELLS) {
			wide.push(k);
			return;
		}
		for (let cx = x0; cx <= x1; cx++)
			for (let cz = z0; cz <= z1; cz++) {
				const at = key(cx, cz);
				const list = grid.get(at);
				if (list) list.push(k);
				else grid.set(at, [k]);
			}
	});
	return { world, masks: legacy ? LEGACY_MASKS : MASKS, grid, low, high, wide };
}

/** Occluders over bare `boxes`, each tagged `layers` (a building by default): a test's walls. */
export function boxOccluders(boxes: readonly Box[], layers: number = LAYER.BUILDING): Occluders {
	return occluders({
		biome: 'city',
		boxes: boxes.map((box) => ({ box, layers })),
		bounds: OPEN_BOUNDS
	});
}

/** How far along from→to (metres) `use` first stops, or null; `ray`'s distance for a line given by a unit direction. */
export function rayDistance(
	o: Occluders,
	origin: Vec3,
	direction: Vec3,
	max: number,
	use: Use,
	options?: RayOptions
): number | null {
	const to = {
		x: origin.x + direction.x * max,
		y: origin.y + direction.y * max,
		z: origin.z + direction.z * max
	};
	return ray(o, origin, to, use, options)?.distance ?? null;
}

/** A box's reach from its centre along world axis `a`. */
function reach(b: Box, a: 'x' | 'y' | 'z'): number {
	let r = 0;
	for (const local of [
		{ x: b.half.x, y: 0, z: 0 },
		{ x: 0, y: b.half.y, z: 0 },
		{ x: 0, y: 0, z: b.half.z }
	])
		r += Math.abs(rotateVector(b.orientation, local)[a]);
	return r;
}

/** Whether a box of `layers` stops what `mask` is for. */
export const stops = (mask: Mask, layers: number): boolean =>
	(layers & mask.stop) !== 0 && (layers & mask.pass) === 0;

/** Whether `p` is inside `b` or on its surface (under its slant, #793). */
function holds(b: Box, p: Vec3): boolean {
	const q = b.orientation;
	const l = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{ x: p.x - b.center.x, y: p.y - b.center.y, z: p.z - b.center.z }
	);
	const e = 1e-6;
	if (Math.abs(l.x) > b.half.x + e || Math.abs(l.y) > b.half.y + e || Math.abs(l.z) > b.half.z + e)
		return false;
	if (b.cuts?.some(({ normal: n, offset }) => n.x * l.x + n.y * l.y + n.z * l.z > offset + e))
		return false;
	const plane = slopePlane(b);
	return (
		!plane || plane.normal.x * l.x + plane.normal.y * l.y + plane.normal.z * l.z <= plane.offset + e
	);
}

// A stamp per box, so a box in several cells is tested once per ray.
let stamp = 0;
let seen = new Uint32Array(0);

/**
 * Where the line from→to first enters something `use` stops on, or null when
 * it gets all the way (less `short`). A box `from` is already in is no
 * obstacle: a round leaves the car its muzzle is in, a look leaves the room.
 */
export function ray(
	o: Occluders,
	from: Vec3,
	to: Vec3,
	use: Use,
	options: RayOptions = {}
): RayHit | null {
	const mask = o.masks[use];
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const dz = to.z - from.z;
	const length = Math.hypot(dx, dy, dz);
	const max = length - (options.short ?? 0);
	if (max <= 1e-9 || (mask.stop === 0 && !options.bodies?.length)) return null;
	const dir = { x: dx / length, y: dy / length, z: dz / length };
	const boxes = o.world.boxes;
	if (seen.length < boxes.length) seen = new Uint32Array(boxes.length * 2);
	stamp = (stamp + 1) >>> 0;
	if (stamp === 0) {
		seen.fill(0);
		stamp = 1;
	}
	let best = max;
	let hit: WorldBox | null = null;
	let body: Box | null = null;
	const test = (k: number) => {
		if (seen[k] === stamp) return;
		seen[k] = stamp;
		const e = boxes[k]!;
		if (!stops(mask, e.layers) || options.skip?.(e) || isGone(o.world, e) || holds(e.box, from))
			return;
		const d = rayBox(e.box, from, dir, best);
		if (d !== null && d < best) {
			best = d;
			hit = e;
		}
	};
	for (const k of o.wide) test(k);
	if (mask.stop !== 0)
		walk(from, dir, max, (cx, cz, enter, leave) => {
			if (enter > best) return false;
			const y0 = from.y + dir.y * enter;
			const y1 = from.y + dir.y * Math.min(leave, max);
			const under = Math.min(y0, y1);
			const over = Math.max(y0, y1);
			for (const k of o.grid.get(key(cx, cz)) ?? []) {
				// Out of the ray's height in this cell: if it meets it in another, it is tested there.
				if (boxes[k]!.box.cuts && (o.low[k]! > over || o.high[k]! < under)) continue;
				test(k);
			}
			return true;
		});
	if (mask.stop & BODY)
		for (const b of options.bodies ?? []) {
			if (holds(b, from)) continue;
			const d = rayBox(b, from, dir, best);
			if (d !== null && d < best) {
				best = d;
				hit = null;
				body = b;
			}
		}
	if (!hit && !body) return null;
	const point = { x: from.x + dir.x * best, y: from.y + dir.y * best, z: from.z + dir.z * best };
	return {
		t: best / length,
		distance: best,
		point,
		layers: body ? BODY : (hit as WorldBox | null)!.layers,
		entry: hit,
		...(body ? { body } : {})
	};
}

/** Whether nothing `use` stops on stands between `from` and `to` (less `short`). */
export function clear(o: Occluders, from: Vec3, to: Vec3, use: Use, options?: RayOptions): boolean {
	return ray(o, from, to, use, options) === null;
}

/**
 * Whether `p` is inside something `use` stops on (a street-height point under
 * a building, say): nothing outside that box can see it, wherever it looks from. On its surface,
 * or in the air of a cut corner (#2111), is not inside: that can be seen.
 */
export function inside(o: Occluders, p: Vec3, use: Use): boolean {
	const mask = o.masks[use];
	const within = (k: number) => {
		const e = o.world.boxes[k]!;
		if (!stops(mask, e.layers) || isGone(o.world, e)) return false;
		return pushOut([e.box], p, 0) !== null;
	};
	return o.wide.some(within) || (o.grid.get(key(cellOf(p.x), cellOf(p.z)))?.some(within) ?? false);
}

/**
 * The cells the plan line from `from` along `dir` for `max` crosses, in order
 * (Amanatides & Woo); `visit` gets each with the distances it enters and leaves
 * it at, and stops the walk by returning false.
 */
function walk(
	from: Vec3,
	dir: Vec3,
	max: number,
	visit: (cx: number, cz: number, enter: number, leave: number) => boolean
): void {
	let cx = cellOf(from.x);
	let cz = cellOf(from.z);
	const sx = dir.x > 0 ? 1 : -1;
	const sz = dir.z > 0 ? 1 : -1;
	const ax = Math.abs(dir.x);
	const az = Math.abs(dir.z);
	const dtx = ax > 1e-12 ? CELL / ax : Infinity;
	const dtz = az > 1e-12 ? CELL / az : Infinity;
	let tx = ax > 1e-12 ? (sx > 0 ? (cx + 1) * CELL - from.x : from.x - cx * CELL) / ax : Infinity;
	let tz = az > 1e-12 ? (sz > 0 ? (cz + 1) * CELL - from.z : from.z - cz * CELL) / az : Infinity;
	let enter = 0;
	for (;;) {
		if (!visit(cx, cz, enter, Math.min(tx, tz))) return;
		if (tx < tz) {
			enter = tx;
			if (enter > max) return;
			cx += sx;
			tx += dtx;
		} else {
			enter = tz;
			if (enter > max) return;
			cz += sz;
			tz += dtz;
		}
	}
}

/**
 * `p` lifted to `by` metres over the floor of `o`'s world where it is under
 * it: a point aimed at a machine's legs (#451) can sit under the street, and
 * a look at it must not end in the hold's floor.
 */
export function overFloor(o: Occluders, p: Vec3, by = 0.5): Vec3 {
	const floor = o.world.bounds.floorAt(p.x, p.z, p.y) + by;
	return p.y >= floor ? p : { x: p.x, y: floor, z: p.z };
}

/** What a blast reaches: a point and how far its body spreads about it. */
export interface Target {
	readonly center: Vec3;
	/** Metres: the sample points sit this far out from the centre along each axis. */
	readonly reach: number;
}

/** How far a blast's middle is set off the surface it burst on before it looks, m. */
const STANDOFF = 0.3;

/** The pilot as a blast reads them (#971 S2): from their shins to their head. */
export function pilotTarget(soles: Vec3): Target {
	return { center: { x: soles.x, y: soles.y + 0.9, z: soles.z }, reach: 0.7 };
}

/** A machine or a foe as a blast reads it: a few metres either way of its middle. */
export function bodyTarget(center: Vec3, reach = 3): Target {
	return { center, reach };
}

/**
 * How much of `target` a blast at `at` reaches (#971 S2): the share, 0..1, of
 * seven points on it (its middle, and `reach` out along each axis) that a
 * `ray` from the blast gets to. A blast on a wall's face is set off it first,
 * on the side it burst, so the wall shields what is behind it and nothing
 * else. With `?occlusion=off`, 1 (a blast's reach was its radius alone).
 */
export function exposure(
	o: Occluders,
	at: Vec3,
	target: Target,
	use: Use = 'blast',
	/** Whether a line gets there, where the caller knows of ways the boxes do not (#3543). */
	gets: (from: Vec3, to: Vec3) => boolean = (from, to) => !ray(o, from, to, use, { short: 0.05 })
): number {
	if (o.masks[use].stop === 0) return 1;
	const from = standOff(o, at, use);
	const { center: c, reach: r } = target;
	const points = [
		c,
		{ x: c.x + r, y: c.y, z: c.z },
		{ x: c.x - r, y: c.y, z: c.z },
		{ x: c.x, y: c.y + r, z: c.z },
		{ x: c.x, y: c.y - r, z: c.z },
		{ x: c.x, y: c.y, z: c.z + r },
		{ x: c.x, y: c.y, z: c.z - r }
	];
	let reached = 0;
	for (const p of points) if (gets(from, p)) reached++;
	return reached / points.length;
}

/**
 * `at` pushed `STANDOFF` clear of the surfaces it is on that `use` stops on:
 * the wall a shell burst on. A box it is deep inside (more than `STANDOFF`)
 * is left alone, never pushed out through a far face; a ray leaves it anyway.
 */
function standOff(o: Occluders, at: Vec3, use: Use): Vec3 {
	const mask = o.masks[use];
	let p = at;
	const near = new Set([...o.wide, ...(o.grid.get(key(cellOf(at.x), cellOf(at.z))) ?? [])]);
	for (const k of near) {
		const e = o.world.boxes[k]!;
		if (!stops(mask, e.layers) || isGone(o.world, e)) continue;
		const out = pushOut([e.box], p, STANDOFF);
		if (out && out.depth <= STANDOFF * 2) p = out.position;
	}
	return p;
}

/** Occlusion (#971 S2), standard: `?occlusion=off` is the kill switch, the old reach through the same calls. */
export function pickOcclusion(search: string): boolean {
	const word = new URLSearchParams(search).get('occlusion')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(word === 'off' || word === '0' || word === 'false');
}

/**
 * The world boxes with any bit of `mask` whose footprint's cells reach within
 * `r` of (x, z) on plan (#971 S3): what a body standing there may touch.
 * Coarse (whole cells), never missing one among the gridded boxes. The boxes
 * too wide for the grid (the hold's slabs, but also the tram beams, long hold
 * dressing runs and the tunnel walkways) are left out unless `wide` names
 * their layers (#2060): then each of those whose reach on plan comes within
 * `r` is in it too. The contact step leaves them out (bounds keeps a body
 * inside the hold).
 */
export function boxesNear(
	o: Occluders,
	x: number,
	z: number,
	r: number,
	mask: number,
	{ wide = 0 }: { wide?: number } = {}
): WorldBox[] {
	const out: WorldBox[] = [];
	const boxes = o.world.boxes;
	if (seen.length < boxes.length) seen = new Uint32Array(boxes.length * 2);
	stamp = (stamp + 1) >>> 0;
	if (stamp === 0) {
		seen.fill(0);
		stamp = 1;
	}
	for (let cx = cellOf(x - r); cx <= cellOf(x + r); cx++)
		for (let cz = cellOf(z - r); cz <= cellOf(z + r); cz++)
			for (const k of o.grid.get(key(cx, cz)) ?? []) {
				if (seen[k] === stamp) continue;
				seen[k] = stamp;
				const e = boxes[k]!;
				if ((e.layers & mask) !== 0 && !isGone(o.world, e)) out.push(e);
			}
	if (wide)
		for (const k of o.wide) {
			const e = boxes[k]!;
			if ((e.layers & mask & wide) === 0 || isGone(o.world, e)) continue;
			const b = e.box;
			if (Math.abs(x - b.center.x) > reach(b, 'x') + r) continue;
			if (Math.abs(z - b.center.z) > reach(b, 'z') + r) continue;
			out.push(e);
		}
	return out;
}
