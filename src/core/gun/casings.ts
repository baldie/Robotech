/**
 * The GU-11's spent brass (#2310): each round fired in Guardian or Battloid
 * kicks a low-poly 55 mm casing out of the pod's side in a short arc. It
 * strikes the floor below the pod (the street, or the roof the Veritech stands
 * on), bounces once or twice, rolls to a stop and lies there. Every strike is a
 * `CasingStrike`: the clatter (src/ui/casingsAudio) is timed to it.
 *
 * On a slope (#4491: a road ramp, a slanted roof, a dune) it rolls down it
 * under gravity, the way the floor falls, its long axis turned across the
 * slope; on level ground it slows and settles; off an edge it falls to what
 * is below. A kerb or a step up stops it. Lying on a floor that moves (a lift's
 * deck, a roof going down) it goes with it.
 *
 * A pool of fixed size, bounded however long the trigger is held: past
 * `cap` lying or flying, each new casing starts the oldest fading (shrinking
 * away over `fadeMs`), so the newest always show and the count never grows.
 * Let go of the trigger and no new ones come; those in the air finish.
 *
 * Purely a look (`view`): nothing in the run reads it. Stepped on frame time
 * by main.ts like the gun's tracers, with its own seeded jitter, never the run.
 *
 * Taste calls (taste:audio for the clatter, a guess for the look): the size,
 * the kick and the cap are guesses, cheap to change here.
 */
import { GRAVITY_SCALE } from '../gravityScale';
import type { Vec3 } from '../math';

export const CASING = {
	/** The drawn casing, metres: about twice a real 55 mm case so it reads beside a 14 m mech. */
	length: 0.42,
	radius: 0.07,
	/** Sideways kick out of the port (m/s), the share of it upward, and the spread either way. */
	kick: 4.2,
	up: 3.4,
	spread: 0.35,
	/** It tumbles end over end this fast in the air (rad/s), give or take half. */
	tumble: 14,
	gravity: 9.81,
	/** Of the speed into the floor, what it keeps on the bounce; along the floor, what it keeps. */
	bounce: 0.38,
	skid: 0.55,
	/** Slower than this into the floor (m/s) and it stops bouncing and lies down. */
	settle: 1.1,
	/** Rolling to a stop along level floor (m/s lost per second). */
	rollDrag: 6,
	/**
	 * On a slope (#4491): steeper than this (rise over run) the floor is a
	 * slope and it rolls down it; gentler is level, and it rolls to a stop.
	 */
	rollGrade: 0.08,
	/** Of gravity's pull down a slope, the share a rolling casing takes: a thin tube, about half. */
	rollPull: 0.5,
	/** Rolling down a slope, what it loses (m/s per second), and the fastest it rolls (m/s). */
	slopeDrag: 0.4,
	rollMax: 5,
	/** Steeper than this the floor is a step, not a slope: down, it falls off; up, it stops against it. */
	edgeGrade: 1,
	/** What it keeps, bounced back off a kerb or a step up. */
	rebound: 0.3,
	/** It turns its long axis across the slope, to roll down it, this fast (rad/s). */
	rollTurn: 8,
	/** A floor that steps down no more than this (m) under a casing lying on it keeps it on it. */
	hold: 0.06,
	/** Struck harder than this (m/s), the strike is heard. */
	heard: 0.9,
	/**
	 * Most in the world, flying or lying, before the oldest fades (#2310):
	 * 1,200 rounds a minute is 20 a second, so desktop keeps three seconds of
	 * fire on the ground and a phone half that. One draw call either way.
	 */
	cap: { desktop: 64, lowPower: 32 },
	/** How long the oldest takes to shrink away once pushed past the cap (ms). */
	fadeMs: 450,
	/** Spare slots for the ones fading, so the newest never wait on them. */
	fadeSlots: 12,
	/** A casing lies this long at most (ms), then fades on its own. */
	lifeMs: 25_000,
	/**
	 * The ejection port, metres back from the muzzle along the barrels, ahead of the hand on the
	 * grip, and out from their middle to the gun's side (#4386, the GU-11 as baked), at a `Pod.size` of 1.
	 */
	portBack: 1.9,
	portOut: 0.22,
	/** The pod's own drift a casing keeps (m/s), at most: a transform's snap is not a throw. */
	carryMax: 30
} as const;

/**
 * The gun bone sits at the pod's breech; the barrels run this far (metres,
 * the game's scale) on along its local axis to the muzzle, times the gun's own size (`Pod.size`). Measured off the baked
 * gun (#4386; tools/assets/graft.test holds it there): by eye it was 4.2, and the
 * flash and tracers hung 1.8 m ahead of the barrels. Only for what is drawn: where
 * a round starts in the rules is FIGHTER_MUZZLE (./gun) and core/guardian/view's.
 */
export const MUZZLE_REACH = 2.41;

/** Where a gun pod's barrels end, and which way they point (a unit vector). */
export interface Pod {
	readonly muzzle: Vec3;
	readonly barrel: Vec3;
	/** How big the gun is drawn (#4479): its bone's own scale. 1 when left out. */
	readonly size?: number;
}

/** The pod's ejection port, and across it to its right on plan, the way the brass goes. */
export function podPort({ muzzle, barrel, size = 1 }: Pod): {
	readonly port: Vec3;
	readonly right: Vec3;
} {
	const flat = Math.hypot(barrel.x, barrel.z) || 1;
	const right = { x: barrel.z / flat, y: 0, z: -barrel.x / flat };
	const back = CASING.portBack * size;
	const out = CASING.portOut * size;
	return {
		port: {
			x: muzzle.x - barrel.x * back + right.x * out,
			y: muzzle.y - barrel.y * back,
			z: muzzle.z - barrel.z * back + right.z * out
		},
		right
	};
}

/** A pod's drift `v` (m/s), held to what a casing keeps. */
export function clampCarry(v: Vec3): Vec3 {
	const speed = Math.hypot(v.x, v.y, v.z);
	if (speed <= CASING.carryMax) return v;
	const k = CASING.carryMax / speed;
	return { x: v.x * k, y: v.y * k, z: v.z * k };
}

export interface Casing {
	live: boolean;
	/** Born this order: the oldest fades first. */
	born: number;
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	/** The floor it falls to (m, its centre lies a radius above). */
	floorY: number;
	/** Heading of its long axis on plan, and its tumble about its short axis (rad). */
	yaw: number;
	pitch: number;
	spin: number;
	/** Turned about its long axis as it rolls along the floor (rad). */
	roll: number;
	/** On the floor and moving along it (#4491): rolling, down a slope or to a stop. */
	rolling: boolean;
	/** Lying on the floor: still, or going with it (`vy`) as the floor under it moves. */
	resting: boolean;
	/** On a deck that carries it (`FloorAt.deckSpeed`, #4491): it goes where that goes. */
	carried: boolean;
	/** Strikes so far. */
	strikes: number;
	ageMs: number;
	/** Null until it starts fading; then ms into the fade. */
	fadingMs: number | null;
}

/** A casing striking the floor: where, how hard (m/s), and whether it is its first. */
export interface CasingStrike {
	readonly at: Vec3;
	readonly speed: number;
	readonly first: boolean;
}

export interface CasingPool {
	readonly cap: number;
	readonly casings: Casing[];
	born: number;
}

export function createCasingPool(cap: number): CasingPool {
	const casings: Casing[] = [];
	for (let i = 0; i < cap + CASING.fadeSlots; i++)
		casings.push({
			live: false,
			born: 0,
			x: 0,
			y: 0,
			z: 0,
			vx: 0,
			vy: 0,
			vz: 0,
			floorY: 0,
			yaw: 0,
			pitch: 0,
			spin: 0,
			roll: 0,
			rolling: false,
			resting: false,
			carried: false,
			strikes: 0,
			ageMs: 0,
			fadingMs: null
		});
	return { cap, casings, born: 0 };
}

/** How many are flying or lying and not yet fading. */
export function standing(pool: CasingPool): number {
	let n = 0;
	for (const c of pool.casings) if (c.live && c.fadingMs === null) n++;
	return n;
}

/** How many are drawn: standing and fading. Never more than cap + fadeSlots. */
export function drawn(pool: CasingPool): number {
	let n = 0;
	for (const c of pool.casings) if (c.live) n++;
	return n;
}

/** Its size as drawn, 1 whole to 0 gone: it shrinks away as it fades. */
export function casingScale(c: Casing): number {
	if (c.fadingMs === null) return 1;
	const t = Math.min(1, c.fadingMs / CASING.fadeMs);
	// Eased, so it lingers a moment then goes.
	return 1 - t * t * (3 - 2 * t);
}

/**
 * One casing out of the port at `port`, kicked along `right` (a unit vector
 * across the pod, flat or not) and up, with the pod's own drift `carry`
 * (m/s), to fall to `floorY`. Past the cap, the oldest standing starts fading.
 */
export function ejectCasing(
	pool: CasingPool,
	port: Vec3,
	right: Vec3,
	floorY: number,
	random: () => number,
	carry: Vec3 = { x: 0, y: 0, z: 0 }
): void {
	if (standing(pool) >= pool.cap) {
		let oldest: Casing | null = null;
		for (const c of pool.casings)
			if (c.live && c.fadingMs === null && (!oldest || c.born < oldest.born)) oldest = c;
		if (oldest) oldest.fadingMs = 0;
	}
	let slot = pool.casings.find((c) => !c.live);
	if (!slot) {
		// Every spare is still fading: the one furthest gone makes way.
		for (const c of pool.casings)
			if (c.fadingMs !== null && (!slot || c.fadingMs > (slot.fadingMs ?? 0))) slot = c;
	}
	if (!slot) return;
	const jitter = () => (random() - 0.5) * 2 * CASING.spread;
	const kick = CASING.kick * (1 + jitter() * 0.5);
	slot.live = true;
	slot.born = pool.born++;
	slot.x = port.x;
	slot.y = port.y;
	slot.z = port.z;
	slot.vx = carry.x + (right.x + jitter()) * kick;
	slot.vy = carry.y + CASING.up * (1 + jitter() * 0.5) + right.y * kick;
	slot.vz = carry.z + (right.z + jitter()) * kick;
	slot.floorY = floorY;
	slot.yaw = Math.atan2(right.x, right.z) + Math.PI / 2 + jitter();
	slot.pitch = random() * Math.PI * 2;
	slot.spin = CASING.tumble * (0.5 + random()) * (random() < 0.5 ? -1 : 1);
	slot.roll = 0;
	slot.rolling = false;
	slot.resting = false;
	slot.carried = false;
	slot.strikes = 0;
	slot.ageMs = 0;
	slot.fadingMs = null;
}

/** The floor under a point (m): the street, or the roof or deck below `y` there. */
export interface FloorAt {
	(x: number, z: number, y: number): number;
	/**
	 * How fast (m/s, up) the floor there is going, where it is a deck that
	 * carries what lies on it (a lift's, #4491); null on any other floor. The
	 * deck's own speed, never the change since the last frame: the run moves it
	 * on the 60 Hz tick, so a frame may see none of its steps, or two.
	 */
	readonly deckSpeed?: (x: number, z: number, y: number) => number | null;
}

/**
 * A casing on its floor, whose floor is now at `floorY`. On a deck that carries
 * it (`deck` its speed, else null) it lies on that wherever it is now. On any
 * other it is held on it as it sinks (or steps down no more than `hold`),
 * pushed up with it as it rises, or falls after it if it sinks faster than a
 * casing falls.
 */
function ride(c: Casing, dtS: number, floorY: number, pull: number, deck: number | null) {
	const sunk = Math.min(0, floorY - c.floorY) / dtS;
	c.floorY = floorY;
	const lie = floorY + CASING.radius;
	if (c.carried && deck !== null) {
		c.y = lie;
		c.vy = deck;
		return;
	}
	c.carried = false;
	if (c.y === lie) c.vy = 0;
	else {
		c.vy -= pull * dtS;
		c.y += c.vy * dtS;
		if (c.y > lie + CASING.hold) return;
		c.y = lie;
		// On it: down as fast as the floor goes, so it leaves the floor only when that drops away.
		c.vy = Math.max(c.vy, sunk);
	}
	if (deck !== null) {
		c.carried = true;
		c.vy = deck;
	}
}

/** How far apart (m) the floor is read either side of a casing for its slope. */
const PROBE = 0.05;
const LEVEL = { x: 0, z: 0 } as const;

/** The floor's rise per metre one way, from either side of `here`: a side over a step is left out. */
function riseOf(ahead: number, here: number, behind: number): number {
	const a = (ahead - here) / PROBE;
	const b = (here - behind) / PROBE;
	const okA = Math.abs(a) <= CASING.edgeGrade;
	const okB = Math.abs(b) <= CASING.edgeGrade;
	return okA && okB ? (a + b) / 2 : okA ? a : okB ? b : 0;
}

/** The floor's rise per metre along x and along z at (x, z), for a thing at `y` on it at `here`. */
function slopeAt(floorAt: FloorAt, x: number, z: number, y: number, here: number) {
	return {
		x: riseOf(floorAt(x + PROBE, z, y), here, floorAt(x - PROBE, z, y)),
		z: riseOf(floorAt(x, z + PROBE, y), here, floorAt(x, z - PROBE, y))
	};
}

/** Still on the floor: it lies there until the floor moves. */
function settle(c: Casing) {
	c.vx = 0;
	c.vy = 0;
	c.vz = 0;
	c.rolling = false;
	c.resting = true;
}

/**
 * One step of a casing on its floor (#4491): it goes with the floor if that
 * moved, is pulled down a slope and slowed along it, then rolls on, held on
 * the floor as it goes, stopped by a kerb or a step up, or over an edge into
 * the air. On level floor and all but still, it lies at rest.
 */
function roll(c: Casing, dtS: number, pull: number, floorAt: FloorAt | undefined) {
	const here = floorAt ? floorAt(c.x, c.z, c.y) : c.floorY;
	ride(c, dtS, here, pull, floorAt?.deckSpeed?.(c.x, c.z, c.y) ?? null);
	if (c.y !== here + CASING.radius) {
		// The floor fell away faster than it falls: in the air after it.
		c.rolling = false;
		return;
	}
	const slope = floorAt ? slopeAt(floorAt, c.x, c.z, c.y, here) : LEVEL;
	const grade = Math.hypot(slope.x, slope.z);
	const sloped = grade > CASING.rollGrade;
	if (sloped) {
		// Down the slope: its share of gravity's pull along it, g sin θ.
		const k = ((pull * CASING.rollPull) / Math.sqrt(1 + grade * grade)) * dtS;
		c.vx -= slope.x * k;
		c.vz -= slope.z * k;
		// Its long axis turns across the slope, level, as a rolling tube lies.
		const across = Math.atan2(-slope.x, -slope.z) + Math.PI / 2;
		const turn = ((((across - c.yaw) % Math.PI) + Math.PI * 1.5) % Math.PI) - Math.PI / 2;
		const most = CASING.rollTurn * dtS;
		c.yaw += Math.max(-most, Math.min(most, turn));
	}
	const along = Math.hypot(c.vx, c.vz);
	const drag = (sloped ? CASING.slopeDrag : CASING.rollDrag) * dtS;
	const left = Math.min(CASING.rollMax, Math.max(0, along - drag));
	if (!sloped && left <= 0.02) return settle(c);
	if (along > 0) {
		c.vx *= left / along;
		c.vz *= left / along;
	}
	const x = c.x + c.vx * dtS;
	const z = c.z + c.vz * dtS;
	const there = floorAt ? floorAt(x, z, c.y) : here;
	const step = CASING.edgeGrade * left * dtS + 0.01;
	if (there > here + step) {
		// A kerb or a step up: it stops against it and comes back a little.
		c.vx *= -CASING.rebound;
		c.vz *= -CASING.rebound;
		if (left * CASING.rebound < 0.2) settle(c);
		return;
	}
	// Turned about its long axis as far as it rolled across it.
	c.roll -= ((c.vx * Math.cos(c.yaw) - c.vz * Math.sin(c.yaw)) / CASING.radius) * dtS;
	c.x = x;
	c.z = z;
	c.floorY = there;
	// Over an edge, into the air: it falls to what is below.
	if (there < here - step) c.rolling = false;
	else c.y = there + CASING.radius;
}

/**
 * Moves every casing on by `dtS` seconds, pushing each strike on the floor
 * into `strikes`. A fade that ends frees its slot. With `floorAt`, a moving
 * casing finds the floor under it as it goes, so one thrown off a roof's edge
 * falls on to the street rather than stopping in the air at roof height, and
 * one on a slope rolls down it (#4491). One at rest looks only while
 * `floorsMove` (a building is down, #2721; a lift's deck rides, #4491): it
 * goes with the floor under it, flat and unheard, down onto the wreck or the
 * hall's floor and back up.
 *
 * Brass that lands on a deck that carries it (`FloorAt.deckSpeed`) strikes it
 * as hard as it closed on it, not as hard as it fell, and goes with it.
 */
export function stepCasings(
	pool: CasingPool,
	dtS: number,
	strikes: CasingStrike[] = [],
	floorAt?: FloorAt,
	floorsMove = false
) {
	if (dtS <= 0) return strikes;
	const dtMs = dtS * 1000;
	const pull = CASING.gravity * GRAVITY_SCALE;
	for (const c of pool.casings) {
		if (!c.live) continue;
		c.ageMs += dtMs;
		if (c.fadingMs !== null) {
			c.fadingMs += dtMs;
			if (c.fadingMs >= CASING.fadeMs) {
				c.live = false;
				continue;
			}
		} else if (c.ageMs >= CASING.lifeMs) c.fadingMs = 0;
		if (c.resting) {
			// Still falling after a floor that left it, it looks until it lies on one.
			if (floorAt && (floorsMove || c.vy < 0))
				ride(c, dtS, floorAt(c.x, c.z, c.y), pull, floorAt.deckSpeed?.(c.x, c.z, c.y) ?? null);
			continue;
		}
		if (c.rolling) {
			roll(c, dtS, pull, floorAt);
			continue;
		}
		const from = c.y;
		c.vy -= pull * dtS;
		c.x += c.vx * dtS;
		c.y += c.vy * dtS;
		c.z += c.vz * dtS;
		// From where it fell from, so a long step does not take it past a thin floor (a lift's leaves).
		const fell = Math.max(from, c.y);
		if (floorAt) c.floorY = floorAt(c.x, c.z, fell);
		const lie = c.floorY + CASING.radius;
		if (c.y > lie) {
			c.pitch += c.spin * dtS;
			continue;
		}
		// On the floor: it struck, or it rolls on from here. A deck that carries it
		// is struck as hard as the two closed.
		c.y = lie;
		const deck = floorAt?.deckSpeed?.(c.x, c.z, fell) ?? null;
		const rise = deck ?? 0;
		if (c.vy < rise) {
			const speed = rise - c.vy;
			if (speed >= CASING.heard)
				strikes.push({ at: { x: c.x, y: c.floorY, z: c.z }, speed, first: c.strikes === 0 });
			c.strikes++;
			if (speed >= CASING.settle) {
				c.vy = rise + speed * CASING.bounce;
				c.vx *= CASING.skid;
				c.vz *= CASING.skid;
				c.spin *= 0.6;
				continue;
			}
		}
		// It lies on its side, long axis flat: the tumble settles, and it rolls,
		// going down with its floor as fast as that goes.
		c.vy = rise;
		c.carried = deck !== null;
		c.pitch = 0;
		c.spin = 0;
		c.rolling = true;
	}
	return strikes;
}
