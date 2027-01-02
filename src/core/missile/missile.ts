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
 *   motor turns it, and weaves a corkscrew of its own about its course that
 *   tightens as it closes: the curving smoke of the show's missile
 *   sequences (the "Itano Circus"), not one straight line.
 * - **Landing.** A missile that passes within `fuse` of the intruder bursts
 *   on it (a hit for the damage model, core/combat/damage DAMAGE.missile);
 *   one that meets a building bursts there; one that runs out of motor after
 *   `lifeMs` bursts in the air.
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
import type { FlightState } from '../flight/model';
import { grounded, type ModeState } from '../guardian/mode';
import { rotateVector, type Quat, type Vec3 } from '../math';
import { DUMBFIRE } from './dumbfire';

export const MISSILE = {
	/** Missiles a press: three from each of the four hardpoints' pods. */
	salvo: 12,
	/** Ms between launches in a salvo: the ripple, about half a second for twelve. */
	rippleMs: 45,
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
	fan: 0.5,
	/** Metres a second at full burn, and how fast it gets there (m/s²). */
	topSpeed: 520,
	accel: 900,
	/** Degrees a second it can turn once lit. */
	turnDeg: 220,
	/** The corkscrew: how far off its course it steers (a fraction of the way ahead)... */
	weave: 0.45,
	/** ...and turns a second (each its own, between these). */
	weaveTurns: [1.2, 2.4],
	/** Inside this many metres of the target the corkscrew straightens out, so it lands. */
	weaveNear: 260,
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
				from: { ...m.from }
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
			else launch(state, craft, t.salvo - state.queued, t, world.share);
			state.queued--;
			state.rippleMs += t.rippleMs;
			launched++;
		}
		// The last one away, the pods reload.
		if (state.queued === 0) state.reloadMs = t.reloadMs;
	} else if (state.reloadMs > 0) state.reloadMs = Math.max(0, state.reloadMs - dtMs);
	let bursts: Burst[] | null = null;
	let hits = 0;
	for (let i = 0; i < state.slots.length; i++) {
		if (!state.slots[i]!.live) continue;
		const m = own(state, i);
		const burst = fly(m, world, dtMs, t);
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
	share?: readonly number[]
): void {
	const on = state.salvoHoming && share?.length ? leastSentAt(state, share) : state.salvoOn;
	const m = own(state, state.next);
	state.next = (state.next + 1) % state.slots.length;
	state.launched++;
	seed = Math.imul(state.launched, 0x9e3779b1) >>> 0;
	const point = t.hardpoints[index % t.hardpoints.length]!;
	const side = Math.sign(point.x);
	const q = craft.orientation;
	rotateInto(spot, q, point.x, point.y, point.z);
	m.position.x = craft.position.x + spot.x;
	m.position.y = craft.position.y + spot.y;
	m.position.z = craft.position.z + spot.z;
	copyInto(m.before, m.position);
	copyInto(m.checked, m.position);
	copyInto(m.from, craft.position);
	rotateInto(m.course, q, 0, 0, 1);
	// Off the rail: out to its own side and down, fanning; the craft's own way on.
	rotateInto(spot, q, side * t.fan * (0.25 + 0.75 * rnd()), t.fan * (rnd() - 0.65), 1);
	const n = Math.hypot(spot.x, spot.y, spot.z);
	const speed = Math.max(0, craft.speed) + t.launchSpeed;
	m.velocity.x = (spot.x / n) * speed;
	m.velocity.y = (spot.y / n) * speed;
	m.velocity.z = (spot.z / n) * speed;
	m.live = true;
	m.gen++;
	m.age = 0;
	m.steps = 0;
	m.homing = state.salvoHoming;
	m.on = on;
	m.dumb = false;
	const [lo, hi] = t.weaveTurns;
	m.weaveRate = (lo + (hi - lo) * rnd()) * (rnd() < 0.5 ? -1 : 1);
	m.weavePhase = rnd() * Math.PI * 2;
}

/** A dumbfire leaves the centreline, straight down the nose: no fan, no weave (#445). */
function launchDumb(state: MissileState, craft: FlightState): void {
	const m = own(state, state.next);
	state.next = (state.next + 1) % state.slots.length;
	state.launched++;
	const q = craft.orientation;
	const p = DUMBFIRE.hardpoint;
	rotateInto(spot, q, p.x, p.y, p.z);
	m.position.x = craft.position.x + spot.x;
	m.position.y = craft.position.y + spot.y;
	m.position.z = craft.position.z + spot.z;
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
const spot = vec();
const want = vec();
const across = vec();
const over = vec();

/** One step of one missile's flight; the burst, if it met something. */
function fly(m: Missile, world: MissileWorld, dtMs: number, t: MissileTuning): Burst | null {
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
	} else if (m.age > t.dropMs) {
		speed = Math.min(t.topSpeed, speed + t.accel * dt);
		// Where it wants to go: the target, or on down its course.
		let near = 1;
		if (m.homing && target) {
			want.x = target.x - m.position.x;
			want.y = target.y - m.position.y;
			want.z = target.z - m.position.z;
			const d = Math.hypot(want.x, want.y, want.z);
			near = Math.min(1, d / t.weaveNear);
			unit(want);
		} else copyInto(want, m.course);
		// The corkscrew about that line, straightening as it closes.
		if (!basis(want)) near = 0;
		const angle = m.weavePhase + 2 * Math.PI * m.weaveRate * (m.age / 1000);
		const swing = t.weave * near;
		want.x += (Math.cos(angle) * across.x + Math.sin(angle) * over.x) * swing;
		want.y += (Math.cos(angle) * across.y + Math.sin(angle) * over.y) * swing;
		want.z += (Math.cos(angle) * across.z + Math.sin(angle) * over.z) * swing;
		unit(want);
		turnToward(m.velocity, want, ((t.turnDeg * Math.PI) / 180) * dt, speed);
	}
	m.position.x += m.velocity.x * dt;
	m.position.y += m.velocity.y * dt;
	m.position.z += m.velocity.z * dt;
	// The world first, every step (#971 S2): it must not pass through a wall
	// or a deck to burst on what is behind it, nor reach a foe through one.
	let wall: number | null = null;
	want.x = m.position.x - m.checked.x;
	want.y = m.position.y - m.checked.y;
	want.z = m.position.z - m.checked.z;
	const reach = Math.hypot(want.x, want.y, want.z);
	if ((world.occluders || world.way || world.cars?.length) && reach > 1e-6) {
		unit(want);
		if (world.way) wall = world.way(m.checked, want, reach);
		else if (world.occluders)
			wall = rayDistance(world.occluders, m.checked, want, reach, 'missile');
		for (const car of world.cars ?? []) wall = rayBox(car, m.checked, want, wall ?? reach) ?? wall;
	}
	// On a foe it truly meets (#1540): the first along its way this step, within the fuse, short of any wall.
	if (foes) {
		const fuse = dumb ? DUMBFIRE.fuse : t.fuse;
		let met: MissileFoe | null = null;
		let first = Infinity;
		let at: Vec3 | null = null;
		for (const f of foes) {
			if (closest(m.before, m.position, f.at) > fuse) continue;
			const p = nearest(m.before, m.position, f.at);
			const along =
				(p.x - m.checked.x) * want.x + (p.y - m.checked.y) * want.y + (p.z - m.checked.z) * want.z;
			if ((wall !== null && along > wall) || along >= first) continue;
			first = along;
			met = f;
			at = p;
		}
		if (met && at) {
			if (dumb) return { at, onTarget: true, dumb, foe: met.id };
			return { at: { x: met.at.x, y: met.at.y, z: met.at.z }, onTarget: true, foe: met.id };
		}
	}
	// On the target: the closest it came this step, within the fuse, short of any wall.
	else if (target && closest(m.before, m.position, target) <= (dumb ? DUMBFIRE.fuse : t.fuse)) {
		const at = nearest(m.before, m.position, target);
		const along =
			(at.x - m.checked.x) * want.x + (at.y - m.checked.y) * want.y + (at.z - m.checked.z) * want.z;
		if (wall === null || along <= wall) {
			if (dumb) return { at, onTarget: true, dumb };
			return { at: { x: target.x, y: target.y, z: target.z }, onTarget: true };
		}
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

/** The point on the segment a→b nearest `p`. */
function nearest(a: Vec3, b: Vec3, p: Vec3): Vec3 {
	const abx = b.x - a.x,
		aby = b.y - a.y,
		abz = b.z - a.z;
	const len2 = abx * abx + aby * aby + abz * abz;
	let k = len2 > 1e-12 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2 : 0;
	k = Math.max(0, Math.min(1, k));
	return { x: a.x + abx * k, y: a.y + aby * k, z: a.z + abz * k };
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
