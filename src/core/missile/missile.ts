/**
 * The fighter's missiles (#221): lock on, launch the swarm, watch it land.
 *
 * The VF-1 carries its missiles on four pivoting hardpoints under the wings
 * (Canon.md, "The missiles"); here they are the UUM-7 pods' Bifors HMM-01
 * micro-missiles, fired in Fighter mode only, in space and over the streets.
 * Guardian and Battloid fight with the gun pod (#220).
 *
 * - **Lock.** Keep the intruder inside `lockConeDeg` of the nose and within
 *   `lockRange` for `lockMs` and it locks; it holds while the intruder stays
 *   inside the wider `holdConeDeg`. Out of it, the lock drains away fast.
 * - **Launch.** A press with the pods loaded rippling out `salvo` missiles,
 *   one every `rippleMs`, from the four hardpoints in turn. Locked, they home;
 *   unlocked, they fly on down the line the nose had, and are wasted unless
 *   the intruder happens to be on it. Then the pods take `reloadMs`, and
 *   they do too when leaving the fighter cuts the ripple short.
 * - **The swarm.** Each missile drops off its rail and fans out before its
 *   motor turns it, at a height and to a side of its own (#4532), then goes
 *   round its course in a wide curl, the next one the other way round, that
 *   straightens as it closes: the curving, crossing smoke of the show's missile
 *   sequences (the "Itano Circus"), not one straight line. How wide is settled
 *   as it leaves (`widest`): as wide as still lands it on where its foe is then,
 *   short of any wall, so close in and between houses it goes straighter.
 * - **Landing.** A missile that passes within `fuse` of the intruder bursts
 *   on it (a hit for the damage model, core/combat/damage DAMAGE.missile);
 *   one that meets a building bursts there; one that runs out of motor after
 *   `lifeMs` bursts in the air.
 *
 * - **Theirs** (#4532): an enemy missile within `meets` of it on its way bursts
 *   it, and is gone too (./intercept).
 *
 * - **The dumbfire** (#445): with the bay holding one, a press sends a single
 *   unguided missile straight down the nose instead (core/missile/dumbfire):
 *   no lock, no weave, a wide fuse, and a burst flagged `dumb` for the big blast.
 *
 * Pooled: `createMissiles` makes every slot once and the step rewrites them
 * in place, so a salvo allocates nothing per missile. Engine-free, on the
 * run's fixed steps. Every number in MISSILE is a taste guess (pacing), in
 * this one place.
 */
import { rayBox, type Box } from '../collision/proxy';
import { rayDistance, type Occluders } from '../world/occlusion';
import { STEP_MS } from '../loop';
import type { FlightState } from '../flight/model';
import { grounded, type ModeState } from '../guardian/mode';
import { clamp, rotateVector, type Quat, type Vec3 } from '../math';
import { DUMBFIRE } from './dumbfire';

export const MISSILE = {
	/** Missiles a press: three from each of the four hardpoints' pods. */
	salvo: 12,
	/** Ms between launches in a salvo: the ripple, two thirds of a second for twelve, so each arc is seen to start (#4532). */
	rippleMs: 60,
	/** Ms from the press until the first leaves, its panels opening (#4088). The fighter's pods have none to open. */
	openMs: 0,
	/** Ms from the last launch, or the ripple cut short, until the pods can fire again. */
	reloadMs: 5000,
	/** Metres: the farthest the lock reaches. */
	lockRange: 1400,
	/** Degrees off the nose the intruder must be inside to start a lock... */
	lockConeDeg: 20,
	/** ...and a lock, once made, holds inside this. */
	holdConeDeg: 40,
	/** Ms on the nose for a lock. */
	lockMs: 750,
	/** How much faster than it builds a lock drains away out of the cone. */
	lockDrain: 3,
	/** Metres a second a missile leaves its rail at, out and down, over the craft's own speed. */
	launchSpeed: 35,
	/** Ms it falls clear and fans out before the motor lights and it turns. */
	dropMs: 150,
	/** How wide the swarm fans as it leaves: up to this, as a fraction of the way ahead. */
	fan: 0.7,
	/** Metres a second at full burn, and how fast it gets there (m/s²). */
	topSpeed: 520,
	accel: 900,
	/** Degrees a second it can turn once lit. */
	turnDeg: 220,
	/** The curl (#4532): how far off its course it steers, at its widest (a fraction of the way ahead)... */
	weave: 0.75,
	/** ...and turns a second (each its own, between these). */
	weaveTurns: [0.6, 1],
	/** How much of the curl's lower half it flies: all of it with the sky under it. */
	dip: 1,
	/** Inside this many metres of the target the curl straightens out, so it lands. */
	weaveNear: 300,
	/** With nothing to home on, the curl is gone by this long after launch (ms): the swarm gathers and flies on together. */
	looseMs: 1300,
	/** It flies at where its foe will be as it gets there, but no further on than this (ms). */
	leadMs: 700,
	/** How fast its foe may break to either side (m/s) and the curl it leaves on still land it (`widest`). */
	dodges: 120,
	/** Ms of motor: past this it bursts where it is. */
	lifeMs: 4200,
	/** Metres: a missile this near the intruder bursts on it (its hit sphere and some). */
	fuse: 9,
	/** Metres: an enemy missile this near it on its way is met, and both burst (#4532). */
	meets: 12,
	/**
	 * Under the wings, in the craft's frame (x right, y up, z forward,
	 * metres): the four hardpoints, outboard left, outboard right, inboard
	 * left, inboard right.
	 */
	hardpoints: [
		{ x: -3.5, y: -0.9, z: -1.2 },
		{ x: 3.5, y: -0.9, z: -1.2 },
		{ x: -2.1, y: -0.9, z: -0.6 },
		{ x: 2.1, y: -0.9, z: -0.6 }
	]
} as const;

export type MissileTuning = typeof MISSILE;

/** Two salvos can be in the air together at most; a third reuses the oldest. */
export const MISSILE_SLOTS = MISSILE.salvo * 2;

/** One missile's slot. Rewritten in place; `gen` turns over at each launch into it. */
export interface Missile {
	live: boolean;
	/** Launches into this slot so far: the renderer starts a new trail when it changes. */
	gen: number;
	/** Ms since launch. */
	age: number;
	readonly position: Vec3;
	/** Where it was a step back, to draw it between steps. */
	readonly before: Vec3;
	/** Metres a second, world. */
	readonly velocity: Vec3;
	/** Where it was when it last checked the city's boxes. */
	readonly checked: Vec3;
	/** Homing on the target (fired locked), or flying on down `course`. */
	homing: boolean;
	/** A dumbfire (#445): straight down `course`, no weave, its own flight and fuse. */
	dumb: boolean;
	/** The unguided course: the nose's line as it fired. */
	readonly course: Vec3;
	/** Where the craft was as it fired (#1486): what a foe it hits turns to. */
	readonly from: Vec3;
	/**
	 * The id of the foe it homes on (#1540), fired locked: it never turns to
	 * another. With that foe gone it flies on down its line. -1: none.
	 */
	on: number;
	/** Its corkscrew: turns a second, where it starts, and which way. */
	weaveRate: number;
	weavePhase: number;
	/** Fired at nothing, how far down its course (m, from `from`) the spot it was aimed at is, by where its curl is over. 0: aimed at none. */
	reach: number;
	/** How much of the curl it flies, 0 to 1: settled as it leaves (`widest`). */
	arc: number;
	/** Where its foe was a step back, homing on it: it flies at where that is going (#4532), or was when it went down. Null: none. */
	seen: Vec3 | null;
	steps: number;
}

/** A slot with nothing in the air, as a client is sent it (#2431, core/net/view): only its turn-over. */
export interface SpentMissile {
	readonly live: false;
	readonly gen: number;
}

export interface Lock {
	/** 0 to 1: how far the lock has built. */
	readonly progress: number;
	readonly locked: boolean;
	/**
	 * The id of the foe it is building or held on (#1540): on another, it
	 * starts again from nothing, so a lock never jumps from a foe that went
	 * down to the next. Absent or null: none (space's one intruder).
	 */
	readonly on?: number | null;
}

export interface MissileState {
	readonly slots: readonly (Missile | SpentMissile)[];
	lock: Lock;
	/** Ms until the pods may fire again: 0 when loaded. */
	reloadMs: number;
	/** Missiles of the salvo still to leave, and ms until the next one does. */
	queued: number;
	rippleMs: number;
	/** Whether the salvo going out homes: it was locked when the press came. */
	salvoHoming: boolean;
	/** Whether what is going out is a dumbfire (#445). */
	salvoDumb: boolean;
	/** The id of the foe the salvo going out homes on (#1540); -1: none. */
	salvoOn: number;
	/**
	 * What the missiles aimed at this step (#1978), as the sim picked it with
	 * its occluders: a foe's id, `AIM_UNNAMED` for a target with none (space's
	 * one intruder), null for nothing. The lock reticle draws this (run.ts
	 * `lockedAt`); the page never picks its own. Absent: not stepped yet.
	 */
	aim?: number | null;
	/** Counts, for the HUD, a headless check and the trails. */
	salvos: number;
	launched: number;
	hits: number;
	next: number;
}

/** What one missile did as it burst this step: where, and whether on the target. */
export interface Burst {
	readonly at: Vec3;
	readonly onTarget: boolean;
	/** A dumbfire's (#445): the big blast. */
	readonly dumb?: boolean;
	/** Where the craft was as it fired the missile (#1486). Absent: unknown. */
	readonly from?: Vec3;
	/** The id of the foe it burst on (#1540), of `MissileWorld.foes`. Absent: none, or no foes listed. */
	readonly foe?: number;
	/** Which of `MissileWorld.incoming` it met in the air, both of them gone (#4532). Absent: none. */
	readonly met?: number;
}

export interface MissileStep {
	/** Missiles that left their rails this step. */
	readonly launched: number;
	/** A salvo started this step (the press was taken). */
	readonly salvo: boolean;
	/** Missiles that burst this step; empty (and shared) when none did. */
	readonly bursts: readonly Burst[];
	/** How many of them burst on the target. */
	readonly hits: number;
}

export interface MissileWorld {
	/** What stops a missile (#971 S2: MASKS.missile): the city's boxes, the SDF-1's hull in space; null for nothing. */
	readonly occluders: Occluders | null;
	/** What stops one instead, where the caller knows of ways in the boxes do not (#3543): how far along `dir` from `from` (m), or null. */
	readonly way?: (from: Vec3, dir: Vec3, max: number) => number | null;
	/** Cars standing where the player left them (#3275), which `occluders` never held: they stop one as a parked car does. */
	readonly cars?: readonly Box[];
	/** The one thing to lock and hit (the intruder's centre), or null. */
	readonly target: Vec3 | null;
	/** What a press sends (#445): a salvo (the default), or one dumbfire, which never locks. */
	readonly load?: 'salvo' | 'dumbfire';
	/** The id of the foe `target` is (#1540): the lock builds on it, a salvo homes on it. */
	readonly targetId?: number | null;
	/**
	 * The foes a locked salvo shares itself out over (#3417), by id, the first
	 * wanted most: each missile takes the one with the fewest on it as it leaves.
	 * Absent or empty: all of it homes on `targetId`.
	 */
	readonly share?: readonly number[];
	/**
	 * Every foe up, by id (#1540): a missile homes on its own by id, and
	 * bursts on whichever it truly meets. Absent: `target` alone (space).
	 */
	readonly foes?: readonly MissileFoe[];
	/** What a salvo with no lock is aimed at (#4532): it curls in on it, and on past. Absent: down the nose. */
	readonly spot?: Vec3;
	/** The enemy's missiles in the air (#4532): one of these met bursts both. A Heavy Rocket flies on through them. */
	readonly incoming?: readonly Incoming[];
}

/** An enemy missile in the air (#4532), over its last step. */
export interface Incoming {
	readonly before: Vec3;
	readonly at: Vec3;
}

/** A foe a missile may meet (#1540): its stable id and where it is. */
export interface MissileFoe {
	readonly id: number;
	readonly at: Vec3;
}

const vec = (): Vec3 => ({ x: 0, y: 0, z: 0 });

/** `MissileState.aim` for a target with no id (#1978): space's one intruder. */
export const AIM_UNNAMED = -1;

export function createMissiles(slots = MISSILE_SLOTS): MissileState {
	return {
		slots: Array.from({ length: slots }, () => emptySlot()),
		lock: { progress: 0, locked: false },
		reloadMs: 0,
		queued: 0,
		rippleMs: 0,
		salvoHoming: false,
		salvoDumb: false,
		salvoOn: -1,
		salvos: 0,
		launched: 0,
		hits: 0,
		next: 0
	};
}

/**
 * Missiles fire from the fighter only, wholly a fighter: never Guardian or
 * Battloid, never mid-transform. The form alone: off the ground too is the
 * run's (`missileReady`, `airborne`, #1140).
 */
export function missilesReady(mode: ModeState | null): boolean {
	return !grounded(mode);
}

/** The nose's line: craft forward in the world. */
export const noseOf = (craft: FlightState): Vec3 => rotateVector(craft.orientation, FORWARD);
const FORWARD: Vec3 = { x: 0, y: 0, z: 1 };

/** Cosine of the angle between the nose and `target`, and the distance to it. */
function bearing(craft: FlightState, target: Vec3): { cos: number; distance: number } {
	const nose = noseOf(craft);
	const dx = target.x - craft.position.x;
	const dy = target.y - craft.position.y;
	const dz = target.z - craft.position.z;
	const distance = Math.hypot(dx, dy, dz);
	if (distance < 1e-6) return { cos: 1, distance };
	return { cos: (nose.x * dx + nose.y * dy + nose.z * dz) / distance, distance };
}

const cosDeg = (deg: number) => Math.cos((deg * Math.PI) / 180);

/** The lock after one step: building on the nose, holding in the wider cone, draining out of it. */
export function stepLock(
	was: Lock,
	craft: FlightState,
	target: Vec3 | null,
	ready: boolean,
	dtMs: number,
	t: MissileTuning = MISSILE,
	on: number | null = null
): Lock {
	if (!ready || !target) return was.progress === 0 ? was : { progress: 0, locked: false };
	// On another foe (#1540), it starts again from nothing.
	const lock: Lock =
		(was.on ?? null) === on
			? was
			: on === null
				? { progress: 0, locked: false }
				: { progress: 0, locked: false, on };
	const { cos, distance } = bearing(craft, target);
	const holds = lock.locked && cos >= cosDeg(t.holdConeDeg) && distance <= t.lockRange * 1.15;
	if (holds) return lock;
	const builds = cos >= cosDeg(t.lockConeDeg) && distance <= t.lockRange;
	const progress = builds
		? Math.min(1, lock.progress + dtMs / t.lockMs)
		: Math.max(0, lock.progress - (dtMs * t.lockDrain) / t.lockMs);
	return on === null
		? { progress, locked: progress >= 1 }
		: { progress, locked: progress >= 1, on };
}

const NO_BURSTS: readonly Burst[] = [];

/**
 * The pool to step from `was` (#1980, copy on write): its own record and slot
 * list, each slot still `was`'s until a step changes it (`stepMissiles` puts a
 * copy in its place first), so the run stepped from keeps its missiles as they
 * were and two runs never share one.
 */
export function copyMissiles(was: MissileState): MissileState {
	return { ...was, slots: was.slots.slice() };
}

/** A slot nothing has left yet. */
const emptySlot = (gen = 0): Missile => ({
	live: false,
	gen,
	age: 0,
	position: vec(),
	before: vec(),
	velocity: vec(),
	checked: vec(),
	homing: false,
	dumb: false,
	course: vec(),
	from: vec(),
	on: -1,
	weaveRate: 0,
	weavePhase: 0,
	reach: 0,
	arc: 0,
	seen: null,
	steps: 0
});

/** A copy of one missile, its vectors its own; a spent slot of a view's (#2431) made whole, to launch from. */
const copyMissile = (m: Missile | SpentMissile): Missile =>
	'position' in m
		? {
				...m,
				position: { ...m.position },
				before: { ...m.before },
				velocity: { ...m.velocity },
				checked: { ...m.checked },
				course: { ...m.course },
				from: { ...m.from },
				seen: m.seen && { ...m.seen }
			}
		: emptySlot(m.gen);

/** Slot `i`, copied into the pool before a step changes it (#1980): never a missile another state holds. */
function own(state: MissileState, i: number): Missile {
	const m = copyMissile(state.slots[i]!);
	(state.slots as Missile[])[i] = m;
	return m;
}

/**
 * One fixed step: the lock, a press, the salvo rippling out, and every missile
 * in the air flown and, where it meets something, burst. `press` is a fresh
 * press this step (consumed by the caller), not a held button.
 *
 * It changes `state`'s own fields and replaces the slots it changes in
 * `state.slots`, never a missile in place (#1980): step a `copyMissiles`
 * copy to leave the state it came from as it was.
 */
export function stepMissiles(
	state: MissileState,
	press: boolean,
	ready: boolean,
	craft: FlightState,
	world: MissileWorld,
	dtMs: number,
	t: MissileTuning = MISSILE
): MissileStep {
	const dumb = world.load === 'dumbfire';
	// What the reticle draws (#1978): this step's target, whether or not a lock builds on it.
	state.aim = world.target === null ? null : (world.targetId ?? AIM_UNNAMED);
	// A dumbfire never locks: the seeker sleeps while the bay holds one.
	state.lock = stepLock(
		state.lock,
		craft,
		world.target,
		ready && !dumb,
		dtMs,
		t,
		world.targetId ?? null
	);
	let salvo = false;
	if (press && ready && state.reloadMs <= 0 && state.queued === 0) {
		salvo = true;
		state.salvos++;
		state.queued = dumb ? 1 : t.salvo;
		state.rippleMs = dumb ? 0 : t.openMs;
		state.salvoDumb = dumb;
		state.salvoHoming = !dumb && state.lock.locked && world.target !== null;
		state.salvoOn = state.salvoHoming ? (state.lock.on ?? -1) : -1;
	}
	let launched = 0;
	if (state.queued > 0 && !ready) {
		// Leaving the fighter mid-ripple, the rest stay on their rails: spent with
		// their salvo, never given back, and the pods reload as after a whole one (#2719).
		// With its panels still opening, none has: the salvo is kept (#4088).
		const kept = !state.salvoDumb && state.queued >= t.salvo;
		state.queued = 0;
		state.reloadMs = kept ? 0 : t.reloadMs;
	} else if (state.queued > 0) {
		state.rippleMs -= dtMs;
		while (state.queued > 0 && state.rippleMs <= 1e-6) {
			if (state.salvoDumb) launchDumb(state, craft);
			else launch(state, craft, t.salvo - state.queued, t, world);
			state.queued--;
			state.rippleMs += t.rippleMs;
			launched++;
		}
		// The last one away, the pods reload.
		if (state.queued === 0) state.reloadMs = t.reloadMs;
	} else if (state.reloadMs > 0) state.reloadMs = Math.max(0, state.reloadMs - dtMs);
	let bursts: Burst[] | null = null;
	let hits = 0;
	const taken = new Set<number>();
	for (let i = 0; i < state.slots.length; i++) {
		if (!state.slots[i]!.live) continue;
		const m = own(state, i);
		const burst = fly(m, world, dtMs, t, taken);
		if (!burst) continue;
		m.live = false;
		(bursts ??= []).push({ ...burst, from: { ...m.from } });
		if (burst.onTarget) hits++;
	}
	state.hits += hits;
	return { launched, salvo, bursts: bursts ?? NO_BURSTS, hits };
}

/** Which of `share` has the fewest missiles in the air after it, the first of those as few. */
function leastSentAt({ slots }: MissileState, share: readonly number[]): number {
	const sent = (id: number) =>
		slots.reduce((n, m) => (m.live && m.homing && m.on === id ? n + 1 : n), 0);
	const counts = share.map(sent);
	return share[counts.indexOf(Math.min(...counts))]!;
}

/** The `index`th missile of the salvo leaves its hardpoint. */
function launch(
	state: MissileState,
	craft: FlightState,
	index: number,
	t: MissileTuning,
	world: MissileWorld
): void {
	const { share } = world;
	const on = state.salvoHoming && share?.length ? leastSentAt(state, share) : state.salvoOn;
	const m = own(state, state.next);
	state.next = (state.next + 1) % state.slots.length;
	state.launched++;
	seed = Math.imul(state.launched, 0x9e3779b1) >>> 0;
	const point = t.hardpoints[index % t.hardpoints.length]!;
	const side = Math.sign(point.x);
	const q = craft.orientation;
	rotateInto(turned, q, point.x, point.y, point.z);
	m.position.x = craft.position.x + turned.x;
	m.position.y = craft.position.y + turned.y;
	m.position.z = craft.position.z + turned.z;
	copyInto(m.before, m.position);
	copyInto(m.checked, m.position);
	copyInto(m.from, craft.position);
	rotateInto(m.course, q, 0, 0, 1);
	m.live = true;
	m.gen++;
	m.age = 0;
	m.steps = 0;
	m.homing = state.salvoHoming;
	m.on = on;
	m.dumb = false;
	// Out its own side, each at a height of its own, high and low by turns (#4532).
	const pair = Math.floor(index / 2);
	const slant =
		(((pair * 0.618034 + (side > 0 ? 0.31 : 0) + 0.12 * rnd()) % 1) - 0.5) * Math.PI * 0.95;
	const [lo, hi] = t.weaveTurns;
	const turns = lo + (hi - lo) * rnd();
	const speed = Math.max(0, craft.speed) + t.launchSpeed;
	const fans = t.fan * (0.7 + 0.3 * rnd());
	const away: Away = (arc, over) => {
		// Over what is in its way: up, and slow to come round.
		const rise = over ? 1.35 : slant;
		const out = side * Math.cos(rise);
		const up = Math.sin(rise);
		// As `basis` has it, whose axes point left and down.
		m.weavePhase = Math.atan2(-up, -out);
		// Over the top or under, every other pair the other way: their trails cross.
		const way = (pair % 2 ? side : -side) * (up < 0 ? -1 : 1);
		m.weaveRate = way * (over ? turns * 0.3 : turns);
		const lift = (up < 0 ? up * t.dip : up) * fans * arc - DROPS * t.fan * t.dip * arc;
		rotateInto(turned, q, out * fans * arc, lift, 1);
		const n = Math.hypot(turned.x, turned.y, turned.z);
		m.arc = arc;
		m.velocity.x = (turned.x / n) * speed;
		m.velocity.y = (turned.y / n) * speed;
		m.velocity.z = (turned.z / n) * speed;
	};
	m.seen = null;
	m.reach = 0;
	const spot = m.homing ? undefined : world.spot;
	if (spot) {
		const way = between(m.from, spot);
		const far = Math.hypot(way.x, way.y, way.z);
		if (far > 1 && unit(way)) {
			copyInto(m.course, way);
			m.reach = far;
		}
	}
	widest(m, away, world, t);
}

/** How far down a missile falls off its rail, as a share of the fan. */
const DROPS = 0.15;
/** The curls one tries as it leaves (`widest`), widest first. */
const ARCS = [1, 0.6, 0.3, 0.1] as const;
/** ...and over the top of something in its way. */
const OVERS = [0.5, 1] as const;
/** Sends the one leaving off on so much of its curl (0 to 1), its own way or `over` the top. */
type Away = (arc: number, over: boolean) => void;
/** A rehearsal's steps (ms), two of the run's, and how many go by between looks for a wall. */
const REHEARSE = { ms: 2 * STEP_MS, look: 4 } as const;

/**
 * Sends `m` off on the widest curl that lands it (#4532): each is flown through
 * here at once against where its foe is now and what stands in the
 * way; straight at it where none does. With nothing to home on, the widest that
 * meets no wall until its curl is over.
 */
function widest(m: Missile, away: Away, world: MissileWorld, t: MissileTuning): void {
	const foe = m.homing
		? (world.foes?.find((f) => f.id === m.on)?.at ?? world.target)
		: m.reach
			? world.spot!
			: null;
	const breaks = foe && m.homing ? t.dodges : 0;
	if (foe && m.homing) m.seen = { x: foe.x, y: foe.y, z: foe.z };
	// Something between them leaves only the wide ones a chance to go round it.
	const way = foe && between(m.position, foe);
	const far = way ? Math.hypot(way.x, way.y, way.z) - t.fuse : 0;
	const shut = !!way && far > 1 && unit(way) && foreseen(world, m.position, way, far) !== null;
	for (const arc of shut ? ARCS.slice(0, 2) : ARCS) {
		away(arc, false);
		if (!lands(m, foe, 0, world, t)) continue;
		// ...and if it breaks to either side as it comes.
		if (!breaks || (lands(m, foe, breaks, null, t) && lands(m, foe, -breaks, null, t))) return;
	}
	// ...or over the top of it, if that lands; else as it may.
	if (shut)
		for (const arc of OVERS) {
			away(arc, true);
			if (lands(m, foe, 0, world, t)) return;
		}
	away(0, false);
}

/**
 * Whether `m`, as it leaves, comes to `mark` the first time it gets there, going across its
 * way at `dodges` m/s, with nothing solid of `world` in between. No `mark`: gets through its curl.
 */
function lands(
	m: Missile,
	mark: Vec3 | null,
	dodges: number,
	world: MissileWorld | null,
	t: MissileTuning
): boolean {
	const g = copyMissile(m);
	const foe = mark && { ...mark };
	const flat = Math.hypot(m.course.x, m.course.z) || 1;
	const [right, back] = [m.course.z / flat, -m.course.x / flat];
	let best = Infinity;
	const dt = REHEARSE.ms / 1000;
	const until = foe ? t.lifeMs : t.looseMs;
	const solid = !!world && (!!world.occluders || !!world.way || !!world.cars?.length);
	for (let k = 1; k * REHEARSE.ms <= until; k++) {
		g.age += REHEARSE.ms;
		if (foe) {
			foe.x += right * dodges * dt;
			foe.z += back * dodges * dt;
		}
		copyInto(g.before, g.position);
		steer(g, foe, REHEARSE.ms, t);
		g.position.x += g.velocity.x * dt;
		g.position.y += g.velocity.y * dt;
		g.position.z += g.velocity.z * dt;
		const there = !!foe && closest(g.before, g.position, foe) <= t.fuse;
		if (solid && (there || k % REHEARSE.look === 0)) {
			const way = between(g.checked, there ? foe : g.position);
			// Up to its foe's own body, which may stand against a wall.
			const far = Math.hypot(way.x, way.y, way.z) - (there ? t.fuse : 0);
			if (far > 1e-3 && unit(way) && foreseen(world, g.checked, way, far) !== null) return false;
			copyInto(g.checked, g.position);
		}
		if (there) return true;
		if (!foe) continue;
		// Gone by it: coming round again is no way to land.
		const far = Math.hypot(foe.x - g.position.x, foe.y - g.position.y, foe.z - g.position.z);
		if (far > best + t.fuse) return false;
		best = Math.min(best, far);
	}
	return !foe;
}

/** How often (steps) one in the air looks where it is going, how far on (ms), and how much of its curl a wall there leaves it. */
const LOOKS = { every: 6, ms: 400, keeps: 0.35 } as const;

/** Straightens `m` at `target` where its curl is taking it into something solid (#4532): its foe has moved since it left. */
function clears(m: Missile, target: Vec3, world: MissileWorld, t: MissileTuning): void {
	if (m.age <= t.dropMs || m.arc < 0.05 || m.steps % LOOKS.every) return;
	if (!world.occluders && !world.way) return;
	copyInto(want, m.velocity);
	const speed = Math.hypot(want.x, want.y, want.z);
	const off = between(m.position, target);
	const far = Math.min((speed * LOOKS.ms) / 1000, Math.hypot(off.x, off.y, off.z) - t.fuse);
	if (far <= 1 || !unit(want) || foreseen(world, m.position, want, far) === null) return;
	// No straighter into the same thing, if that is between them.
	if (unit(off) && foreseen(world, m.position, off, far) === null) m.arc *= LOOKS.keeps;
}

/** Whether `m` has come to `spot`, or gone by it. */
function passed({ position: p, velocity: v }: Missile, spot: Vec3, near: number): boolean {
	const way = between(p, spot);
	return Math.hypot(way.x, way.y, way.z) < near || way.x * v.x + way.y * v.y + way.z * v.z < 0;
}

/** Turns a lit missile's velocity: toward `target`, or on down its course, by way of its curl. */
function steer(m: Missile, target: Vec3 | null, dtMs: number, t: MissileTuning): void {
	if (m.age <= t.dropMs) {
		if (m.homing && target) m.seen = { x: target.x, y: target.y, z: target.z };
		return;
	}
	const dt = dtMs / 1000;
	const speed = Math.min(
		t.topSpeed,
		Math.hypot(m.velocity.x, m.velocity.y, m.velocity.z) + t.accel * dt
	);
	// Where it wants to go: the target, or on down its course.
	let near: number;
	if (m.homing && target) {
		const far = Math.hypot(
			target.x - m.position.x,
			target.y - m.position.y,
			target.z - m.position.z
		);
		// Less of it the less its motor has to spare over flying straight there: never spent on the way.
		const spare = ((t.lifeMs - m.age) / 1000) * t.topSpeed - far;
		near = Math.min(1, far / t.weaveNear, Math.max(0, spare / (far * 0.5)));
		// At where it will be by then, as it goes now.
		const ahead = m.seen ? Math.min(t.leadMs, (1000 * far) / Math.max(1, speed)) / dtMs : 0;
		const s = (m.seen ??= { x: target.x, y: target.y, z: target.z });
		want.x = target.x + (target.x - s.x) * ahead - m.position.x;
		want.y = target.y + (target.y - s.y) * ahead - m.position.y;
		want.z = target.z + (target.z - s.z) * ahead - m.position.z;
		copyInto(s, target);
		unit(want);
	} else {
		copyInto(want, m.course);
		near = Math.max(0, 1 - m.age / t.looseMs);
		if (m.on < 0 && !m.homing) near = Math.min(near, gather(m, t));
	}
	// The curl about that line, straightening as it closes.
	if (!basis(want)) near = 0;
	const angle = m.weavePhase + 2 * Math.PI * m.weaveRate * (m.age / 1000);
	const swing = t.weave * m.arc * near;
	const aside = Math.cos(angle) * swing;
	const down = Math.sin(angle) * swing * (Math.sin(angle) > 0 ? t.dip : 1);
	want.x += across.x * aside + over.x * down;
	want.y += across.y * aside + over.y * down;
	want.z += across.z * aside + over.z * down;
	unit(want);
	turnToward(m.velocity, want, ((t.turnDeg * Math.PI) / 180) * dt, speed);
}

/**
 * `want`, for one fired at nothing: back to the line it was fired down, a way
 * ahead of it. How much of its curl is left: none by the spot it was aimed at.
 */
function gather(m: Missile, t: MissileTuning): number {
	const { course: c, from, position: p, reach } = m;
	const gone = (p.x - from.x) * c.x + (p.y - from.y) * c.y + (p.z - from.z) * c.z;
	const left = reach - gone;
	// At the spot itself while it is ahead; past it, on down the line.
	const along = gone + (reach && left > t.fuse ? Math.min(left, t.weaveNear) : t.weaveNear);
	want.x = from.x + c.x * along - p.x;
	want.y = from.y + c.y * along - p.y;
	want.z = from.z + c.z * along - p.z;
	unit(want);
	return reach ? clamp(left / t.weaveNear, 0, 1) : 1;
}

/** A dumbfire leaves the centreline, straight down the nose: no fan, no weave (#445). */
function launchDumb(state: MissileState, craft: FlightState): void {
	const m = own(state, state.next);
	state.next = (state.next + 1) % state.slots.length;
	state.launched++;
	const q = craft.orientation;
	const p = DUMBFIRE.hardpoint;
	rotateInto(turned, q, p.x, p.y, p.z);
	m.position.x = craft.position.x + turned.x;
	m.position.y = craft.position.y + turned.y;
	m.position.z = craft.position.z + turned.z;
	copyInto(m.before, m.position);
	copyInto(m.checked, m.position);
	copyInto(m.from, craft.position);
	rotateInto(m.course, q, 0, 0, 1);
	const speed = Math.max(0, craft.speed) + DUMBFIRE.launchSpeed;
	m.velocity.x = m.course.x * speed;
	m.velocity.y = m.course.y * speed;
	m.velocity.z = m.course.z * speed;
	m.live = true;
	m.gen++;
	m.age = 0;
	m.steps = 0;
	m.homing = false;
	m.on = -1;
	m.dumb = true;
	m.weaveRate = 0;
	m.weavePhase = 0;
	m.reach = 0;
	m.arc = 0;
	m.seen = null;
}

/** Mulberry32 (core/breach/random) on one module seed: no closure per missile. */
let seed = 0;
function rnd(): number {
	seed = (seed + 0x6d2b79f5) >>> 0;
	let r = seed;
	r = Math.imul(r ^ (r >>> 15), r | 1);
	r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
	return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
}

/** core/math rotateVector, into `out`. */
function rotateInto(out: Vec3, q: Quat, x: number, y: number, z: number): void {
	const tx = 2 * (q.y * z - q.z * y);
	const ty = 2 * (q.z * x - q.x * z);
	const tz = 2 * (q.x * y - q.y * x);
	out.x = x + q.w * tx + q.y * tz - q.z * ty;
	out.y = y + q.w * ty + q.z * tx - q.x * tz;
	out.z = z + q.w * tz + q.x * ty - q.y * tx;
}

function copyInto(into: Vec3, from: Vec3) {
	into.x = from.x;
	into.y = from.y;
	into.z = from.z;
}

// Scratch, reused every step.
const turned = vec();
const want = vec();
const across = vec();
const over = vec();

/** How far along unit `dir` from `from` (m) something solid stops a missile; null with nothing within `max`. */
function stopped(world: MissileWorld, from: Vec3, dir: Vec3, max: number): number | null {
	let wall: number | null = null;
	if (world.way) wall = world.way(from, dir, max);
	else if (world.occluders) wall = rayDistance(world.occluders, from, dir, max, 'missile');
	for (const car of world.cars ?? []) wall = rayBox(car, from, dir, wall ?? max) ?? wall;
	return wall;
}

/**
 * `stopped`, for a look ahead (`lands`, `clears`): against the city's boxes alone, where a
 * building is its shut shell. Through `way` every curl tried looked in at the doorways and
 * windows it passed, which plans all that stands in there, in that step.
 */
function foreseen(world: MissileWorld, from: Vec3, dir: Vec3, max: number): number | null {
	if (!world.occluders) return stopped(world, from, dir, max);
	const wall = rayDistance(world.occluders, from, dir, max, 'missile');
	return (world.cars ?? []).reduce((w, car) => rayBox(car, from, dir, w ?? max) ?? w, wall);
}

/** One of theirs met in the air (#4532): which, where both burst, and how far along its step (m). */
interface Meeting {
	readonly which: number;
	readonly at: Vec3;
	readonly along: number;
}

/**
 * The first of theirs `m` came within `meets` of this step (#4532), each moving
 * as it goes: so two that close fast never step through one another. None that
 * is `taken`, past the `wall` it ran into, or with something solid between.
 */
function meeting(
	m: Missile,
	world: MissileWorld,
	incoming: readonly Incoming[],
	taken: ReadonlySet<number>,
	wall: number | null,
	meets: number
): Meeting | null {
	const far = Math.hypot(
		m.position.x - m.before.x,
		m.position.y - m.before.y,
		m.position.z - m.before.z
	);
	let first: Meeting | null = null;
	for (let i = 0; i < incoming.length; i++) {
		if (taken.has(i)) continue;
		const o = incoming[i]!;
		// From theirs to ours, as the step begins and as it ends.
		const a = between(o.before, m.before);
		const b = between(o.at, m.position);
		if (closest(a, b, ORIGIN) > meets) continue;
		const k = nearestShare(a, b, ORIGIN);
		const along = far * k;
		if ((wall !== null && along > wall) || (first && along >= first.along)) continue;
		const mine = mix(m.before, m.position, k);
		const theirs = mix(o.before, o.at, k);
		const gap = between(mine, theirs);
		const apart = Math.hypot(gap.x, gap.y, gap.z);
		if (apart > 1e-3 && unit(gap) && stopped(world, mine, gap, apart) !== null) continue;
		first = { which: i, at: mix(mine, theirs, 0.5), along };
	}
	return first;
}

/** One step of one missile's flight; the burst, if it met something. */
function fly(
	m: Missile,
	world: MissileWorld,
	dtMs: number,
	t: MissileTuning,
	/** Those of `world.incoming` another has met already this step. */
	taken: Set<number>
): Burst | null {
	const dt = dtMs / 1000;
	m.age += dtMs;
	m.steps++;
	copyInto(m.before, m.position);
	const foes = world.foes;
	// Its own foe, by id (#1540); with that foe gone it flies on down its line.
	let target = world.target;
	if (foes) {
		target = null;
		if (m.homing) {
			for (const f of foes) if (f.id === m.on) target = f.at;
			// Gone: on to where it last was, and whoever is there, then on down its line (#4532).
			if (!target && m.seen && !passed(m, m.seen, t.fuse)) target = m.seen;
			if (!target) {
				m.homing = false;
				copyInto(want, m.velocity);
				if (unit(want)) copyInto(m.course, want);
			}
		}
	}
	let speed = Math.hypot(m.velocity.x, m.velocity.y, m.velocity.z);
	const dumb = m.dumb;
	const lifeMs = dumb ? DUMBFIRE.lifeMs : t.lifeMs;
	if (dumb) {
		// Straight down its course: the motor only speeds it up.
		if (m.age > DUMBFIRE.dropMs) speed = Math.min(DUMBFIRE.topSpeed, speed + DUMBFIRE.accel * dt);
		m.velocity.x = m.course.x * speed;
		m.velocity.y = m.course.y * speed;
		m.velocity.z = m.course.z * speed;
	} else {
		if (target) clears(m, target, world, t);
		steer(m, target, dtMs, t);
	}
	m.position.x += m.velocity.x * dt;
	m.position.y += m.velocity.y * dt;
	m.position.z += m.velocity.z * dt;
	// The world first, every step (#971 S2): it must not pass through a wall
	// or a deck to burst on what is behind it, nor reach a foe through one.
	let wall: number | null = null;
	/** Theirs it met in the air (#4532), and how far along this step. */
	let met: Meeting | null = null;
	want.x = m.position.x - m.checked.x;
	want.y = m.position.y - m.checked.y;
	want.z = m.position.z - m.checked.z;
	const reach = Math.hypot(want.x, want.y, want.z);
	if ((world.occluders || world.way || world.cars?.length) && reach > 1e-6) {
		unit(want);
		wall = stopped(world, m.checked, want, reach);
	}
	if (!dumb && world.incoming?.length)
		met = meeting(m, world, world.incoming, taken, wall, t.meets);
	// On a foe it truly meets (#1540): the first along its way this step, within the fuse, short of any wall.
	if (foes) {
		const fuse = dumb ? DUMBFIRE.fuse : t.fuse;
		let on: MissileFoe | null = null;
		let first = met ? met.along : Infinity;
		let at: Vec3 | null = null;
		for (const f of foes) {
			if (closest(m.before, m.position, f.at) > fuse) continue;
			const p = nearest(m.before, m.position, f.at);
			const along =
				(p.x - m.checked.x) * want.x + (p.y - m.checked.y) * want.y + (p.z - m.checked.z) * want.z;
			if ((wall !== null && along > wall) || along >= first) continue;
			first = along;
			on = f;
			at = p;
		}
		if (on && at) {
			if (dumb) return { at, onTarget: true, dumb, foe: on.id };
			return { at: { x: on.at.x, y: on.at.y, z: on.at.z }, onTarget: true, foe: on.id };
		}
	}
	// On the target: the closest it came this step, within the fuse, short of any wall.
	else if (target && closest(m.before, m.position, target) <= (dumb ? DUMBFIRE.fuse : t.fuse)) {
		const at = nearest(m.before, m.position, target);
		const along =
			(at.x - m.checked.x) * want.x + (at.y - m.checked.y) * want.y + (at.z - m.checked.z) * want.z;
		if ((wall === null || along <= wall) && !(met && met.along < along)) {
			if (dumb) return { at, onTarget: true, dumb };
			return { at: { x: target.x, y: target.y, z: target.z }, onTarget: true };
		}
	}
	if (met) {
		taken.add(met.which);
		return { at: met.at, onTarget: false, met: met.which };
	}
	if (wall !== null) {
		const at = {
			x: m.checked.x + want.x * wall,
			y: m.checked.y + want.y * wall,
			z: m.checked.z + want.z * wall
		};
		return dumb ? { at, onTarget: false, dumb } : { at, onTarget: false };
	}
	copyInto(m.checked, m.position);
	if (m.age >= lifeMs)
		return dumb
			? { at: { ...m.position }, onTarget: false, dumb }
			: { at: { ...m.position }, onTarget: false };
	return null;
}

function unit(v: Vec3): boolean {
	const n = Math.hypot(v.x, v.y, v.z);
	if (n < 1e-9) return false;
	v.x /= n;
	v.y /= n;
	v.z /= n;
	return true;
}

/** Sets `across` and `over` square to the unit `d` and each other; false if `d` is nothing. */
function basis(d: Vec3): boolean {
	if (Math.hypot(d.x, d.y, d.z) < 1e-9) return false;
	// Across d and world up, unless d is near vertical.
	const upX = Math.abs(d.y) < 0.9 ? 0 : 1;
	const upY = Math.abs(d.y) < 0.9 ? 1 : 0;
	across.x = -d.z * upY;
	across.y = d.z * upX;
	across.z = d.x * upY - d.y * upX;
	unit(across);
	over.x = d.y * across.z - d.z * across.y;
	over.y = d.z * across.x - d.x * across.z;
	over.z = d.x * across.y - d.y * across.x;
	return true;
}

/** Turns `velocity` toward the unit `to` by at most `maxAngle` radians, at `speed`. */
function turnToward(velocity: Vec3, to: Vec3, maxAngle: number, speed: number): void {
	const n = Math.hypot(velocity.x, velocity.y, velocity.z);
	let fx = n > 1e-9 ? velocity.x / n : to.x;
	let fy = n > 1e-9 ? velocity.y / n : to.y;
	let fz = n > 1e-9 ? velocity.z / n : to.z;
	const cos = Math.max(-1, Math.min(1, fx * to.x + fy * to.y + fz * to.z));
	const angle = Math.acos(cos);
	if (angle <= maxAngle) {
		fx = to.x;
		fy = to.y;
		fz = to.z;
	} else {
		// Slerp from f toward `to` by maxAngle.
		const sin = Math.sin(angle);
		const a = Math.sin(angle - maxAngle) / sin;
		const b = Math.sin(maxAngle) / sin;
		fx = fx * a + to.x * b;
		fy = fy * a + to.y * b;
		fz = fz * a + to.z * b;
	}
	const k = Math.hypot(fx, fy, fz) || 1;
	velocity.x = (fx / k) * speed;
	velocity.y = (fy / k) * speed;
	velocity.z = (fz / k) * speed;
}

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };
const between = (a: Vec3, b: Vec3): Vec3 => ({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z });
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => ({
	x: a.x + (b.x - a.x) * k,
	y: a.y + (b.y - a.y) * k,
	z: a.z + (b.z - a.z) * k
});

/** The point on the segment a→b nearest `p`. */
function nearest(a: Vec3, b: Vec3, p: Vec3): Vec3 {
	return mix(a, b, nearestShare(a, b, p));
}

/** How far along the segment a→b (0..1) it comes nearest `p`. */
function nearestShare(a: Vec3, b: Vec3, p: Vec3): number {
	const abx = b.x - a.x,
		aby = b.y - a.y,
		abz = b.z - a.z;
	const len2 = abx * abx + aby * aby + abz * abz;
	const k = len2 > 1e-12 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2 : 0;
	return Math.max(0, Math.min(1, k));
}

/** The closest the segment a→b comes to `p`, metres. */
function closest(a: Vec3, b: Vec3, p: Vec3): number {
	const abx = b.x - a.x,
		aby = b.y - a.y,
		abz = b.z - a.z;
	const len2 = abx * abx + aby * aby + abz * abz;
	let k = len2 > 1e-12 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2 : 0;
	k = Math.max(0, Math.min(1, k));
	return Math.hypot(a.x + abx * k - p.x, a.y + aby * k - p.y, a.z + abz * k - p.z);
}

/** Clears the sky and reloads: a restart. */
export function resetMissiles(state: MissileState): void {
	for (let i = 0; i < state.slots.length; i++) if (state.slots[i]!.live) own(state, i).live = false;
	state.lock = { progress: 0, locked: false };
	state.reloadMs = 0;
	state.queued = 0;
	state.rippleMs = 0;
	state.salvoDumb = false;
}
