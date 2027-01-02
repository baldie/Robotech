/**
 * The boss lands, walks, and fires its swarm in retreat (#1395). David,
 * 2026-12-14: "Allow the boss to land and walk purposefully. Boss can also
 * fire swarm missiles when damaged, but only has a bay size of 1 and fires in
 * retreat. Player hears warning of missile lock. When this particular enemy
 * fires it must fly backwards and upwards away from player."
 *
 * Two things, both on the boss's own record (`Lead.boss`), stepped on the
 * fixed tick after its roam (guide/roam), seeded, its target an argument:
 *
 * - **Its feet.** Every so often in the air it chooses to come down on the
 *   street under it and walk somewhere with a reason: to the intersection
 *   short of its target (`close`), or to one off its target's side (`flank`).
 *   It walks the streets to it (along its own street, then along the cross
 *   street), never over a lot or a run a superblock built over; it holds there
 *   facing the target, then takes off again and the roam has it back. Its
 *   guns keep firing as the roam fires them throughout. She never comes down
 *   through a deck nor climbs into one (#3104): with something over the street
 *   under her she looks for a landing elsewhere, and with something over her
 *   head she first walks out from under it (`clear`).
 * - **Its swarm.** At or under `threshold` of its health it carries one salvo
 *   (a bay of 1). With its target spotted and in range it locks on, which the
 *   player hears (the `lock` body event), and after `lockMs` it springs back
 *   and up, away from the target, and ripples the salvo out as it goes (the
 *   `salvo` event). Then the bay takes `reloadMs` before it can lock again.
 *   The endless boss's bay grows (#1953, `Lead.bay`): that many salvos ripple
 *   out back to back after the one lock, whose warning keeps its length.
 *   Each missile lands as an impact-cannon shell does (a shot drawn from its
 *   launcher, a shell that bursts where it lands): the same blast on the
 *   player, the street and the buildings, through the same pipe.
 *
 * Smart, not psychic (#2695): both go by where she sees her target, or else
 * by where she last saw or heard it (`Alert.at`). With no lead she locks on
 * nothing, and lands only to walk back toward a target far off, as the roam's
 * prowl does (#691): the one thing here that reads where a hidden one is.
 *
 * The model is a single scan with no joints (craft `queadluun`), so its walk
 * is a procedural gait of the whole body: `bossGait` gives the bob and sway
 * from its stride, and how far it has stood up out of its flying pose, for
 * the render to read (core/foes/pods `foeLook`).
 *
 * Engine-free, deterministic. Taste call (pacing): every number in
 * BOSS_MOVES is a guess, not yet seen by David. `?bossmoves=off` (sim) is the
 * kill switch.
 */
import type { Lead } from '../guide/lead';
import {
	landing,
	ROAM,
	type Quarry,
	type RoamShot,
	type RoamStep,
	type RoamWorld,
	type Shell
} from '../guide/roam';
import { edgeKey } from '../city/ways';
import { healthFraction, isDown } from '../combat/damage';
import { rotateVector, scale, sub, type Quat, type Vec3 } from '../math';
import { clearAt, thrownTo } from '../world/contact';
import { BOSS_GAIT } from './bossGait';
import { onStreet } from './unstick';

export { bossGait } from './bossGait';

export const BOSS_MOVES = {
	// Its gait, drawn (core/foes/bossGait): its stride, dip, sway and stand-up.
	...BOSS_GAIT,
	// --- Its feet ---
	/** Ms in the air before it next thinks of landing, between these. */
	airMs: [8000, 15000] as const,
	/** Ms before it tries again when there was nowhere worth walking to. */
	retryMs: 2000,
	// `stand`, its body's centre over its soles: BOSS_GAIT's (#1289: Miriya hangs by it too).
	/** M/s it comes down, and goes back up. */
	descend: 16,
	ascend: 18,
	/** M over the street it climbs to before the roam has it back (the roam's hunting height). */
	liftTo: 44,
	/** M/s it walks: under a Regult's 24, an armour stalking, not running. */
	walkSpeed: 12,
	/** Ms it may stay on its feet, between these, before it takes off. */
	walkMs: [15000, 20000] as const,
	/** Ms it holds at its goal, facing the target, before it takes off. */
	holdMs: 2500,
	/** M short of its target the `close` goal aims. */
	closeStop: 120,
	/** M off its target's side the `flank` goal aims. */
	flankOff: 160,
	/** Out of ten goals, how many are `flank` (the rest `close`). */
	flankShare: 0.4,
	/**
	 * Its goal must be at least this far by the streets, at most what it walks
	 * in its shortest stay (`walkSpeed` x `walkMs[0]`, about a block), and its
	 * target within `sense`.
	 */
	minWalk: 40,
	sense: 900,
	/** M it keeps inside a street's edge as it lands and walks. */
	kerb: 4,
	/** Its search for open sky from under a deck (#3104): rings this far apart, out to `reach`, m. */
	wayOut: { ring: 3, reach: 60 },
	// --- Its swarm ---
	/** Its health share at or under which it carries the salvo. */
	threshold: 0.5,
	/** Ms from the lock (the player hears it) to the first missile. */
	lockMs: 1800,
	/** Missiles in the one salvo, and ms between them. */
	salvo: 8,
	rippleMs: 70,
	/** Ms the bay takes to fill again after the salvo is out. */
	reloadMs: 15000,
	/** M/s it backs away from the target, and climbs, as it fires. */
	retreat: { back: 40, up: 24 },
	/** Ms it keeps backing up and climbing: the whole ripple, and a beat after it. */
	retreatMs: 1500,
	/** M it locks on from, between these. */
	range: [100, 900] as const,
	/** It never climbs past this, m (the roam's ceiling); it only locks with room to climb under it. */
	ceiling: 190,
	/** M/s a missile flies, and how far round the target they land (m). */
	missileSpeed: 300,
	scatter: 14
} as const;

type Widen<T> = T extends number
	? number
	: T extends readonly [infer A, infer B]
		? readonly [Widen<A>, Widen<B>]
		: T extends object
			? { readonly [K in keyof T]: Widen<T[K]> }
			: T;
export type BossTuning = Widen<typeof BOSS_MOVES>;

export type BossFeet = 'air' | 'landing' | 'afoot' | 'lifting';
export type BossBay = 'loaded' | 'lock' | 'away' | 'reload';

/** The boss's own state (#1395), on its record. */
export interface BossMoves {
	/** Its generator's state. */
	readonly seed: number;
	readonly feet: BossFeet;
	/** In the air, ms to its next thought of landing; on its feet, ms it may stay. */
	readonly feetMs: number;
	/** Where it walks to, and why (`clear`: out from under a deck, to take off). Null in the air. */
	readonly goal: Vec3 | null;
	readonly why: 'close' | 'flank' | 'clear' | null;
	/** Ms it has held at its goal; walking `clear`, ms since it chose the way. */
	readonly heldMs: number;
	/** M walked, for its footfalls and its gait. */
	readonly stride: number;
	/** How far it stands up out of its flying pose, 0-1. */
	readonly upright: number;
	readonly bay: BossBay;
	/** Ms left of the lock, the retreat or the reload. */
	readonly bayMs: number;
	/** Missiles still to leave in this salvo, and ms to the next. */
	readonly queue: number;
	readonly rippleMs: number;
	/** Its velocity while it backs away firing; null otherwise. */
	readonly retreat: Vec3 | null;
	/** How many locks it has begun, and salvos it has fired: their events read the change. */
	readonly locks: number;
	readonly salvos: number;
	/** Where it locked on: its target as it locked. */
	readonly lockedAt: Vec3 | null;
}

/** `?bossmoves=off` (#1395): the kill switch. Sim: it changes what the boss does. On by default. */
export function pickBossMoves(search: string): BossTuning | null {
	const raw = new URLSearchParams(search).get('bossmoves')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return raw === 'off' || raw === '0' || raw === 'false' ? null : BOSS_MOVES;
}

/** Mulberry32, one draw: the value and the generator's next state. */
function draw(s: number): [number, number] {
	const next = (s + 0x6d2b79f5) >>> 0;
	let t = next;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** A boss fresh in the city: in the air, bay loaded. `salt` sets one apart from another. */
export function createBoss(seed: number, salt = 0, t: BossTuning = BOSS_MOVES): BossMoves {
	const [r, s] = draw((seed ^ 0x1395 ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0);
	return {
		seed: s,
		feet: 'air',
		feetMs: t.airMs[0] + r * (t.airMs[1] - t.airMs[0]),
		goal: null,
		why: null,
		heldMs: 0,
		stride: 0,
		upright: 0,
		bay: 'loaded',
		bayMs: 0,
		queue: 0,
		rippleMs: 0,
		retreat: null,
		locks: 0,
		salvos: 0,
		lockedAt: null
	};
}

/** Whether it is on its feet or on its way to or from them: the boss, not the roam, moves it. */
export function bossGrounded(foe: Lead): boolean {
	return !!foe.boss && foe.boss.feet !== 'air';
}

/** Whether the boss, not the roam, places it this step: on its feet, or backing away firing. */
export function bossDriving(foe: Lead): boolean {
	return !!foe.boss && (foe.boss.feet !== 'air' || foe.boss.bay === 'away');
}

const yawQuat = (dx: number, dz: number, or: Quat): Quat => {
	if (Math.hypot(dx, dz) < 1e-6) return or;
	const yaw = Math.atan2(dx, dz);
	return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
};

/** The street running along z whose band holds `x` (inside its kerb), or -1. */
function laneOf(list: readonly number[], widths: readonly number[], v: number, kerb: number) {
	for (let k = 0; k < list.length; k++)
		if (Math.abs(v - list[k]!) <= widths[k]! / 2 - kerb) return k;
	return -1;
}

/** The index of the grid line nearest `v`. */
function nearest(list: readonly number[], v: number): number {
	let best = 0;
	for (let k = 1; k < list.length; k++)
		if (Math.abs(list[k]! - v) < Math.abs(list[best]! - v)) best = k;
	return best;
}

/** Whether every run of street along line `k` between `a` and `b` (indices on the other axis) is open. */
function runOpen(w: RoamWorld, alongZ: boolean, k: number, a: number, b: number): boolean {
	if (!w.closed?.size) return true;
	const lo = Math.min(a, b),
		hi = Math.max(a, b);
	for (let m = lo; m < hi; m++) {
		const key = alongZ ? edgeKey(k, m, k, m + 1) : edgeKey(m, k, m + 1, k);
		if (w.closed.has(key)) return false;
	}
	return true;
}

/** Whether `p` is over a building's lot. */
function overLot(w: RoamWorld, p: { x: number; z: number }): boolean {
	for (const b of w.buildings)
		if (p.x >= b.lot.x0 && p.x <= b.lot.x1 && p.z >= b.lot.z0 && p.z <= b.lot.z1) return true;
	return false;
}

/**
 * The street walk from `p` to the intersection `goal` (#1395): along the
 * street it stands on, then along the cross street. Null if it stands on no
 * street, or a run on the way is built over.
 */
export function streetWalk(
	w: RoamWorld,
	p: { x: number; z: number },
	goal: { i: number; j: number },
	kerb: number
): { x: number; z: number }[] | null {
	const gx = w.xs[goal.i]!,
		gz = w.zs[goal.j]!;
	const a = laneOf(w.xs, w.xw, p.x, kerb); // on a street along z
	if (a >= 0) {
		const jFrom = nearest(w.zs, p.z);
		if (runOpen(w, true, a, jFrom, goal.j) && runOpen(w, false, goal.j, a, goal.i))
			return [
				{ x: p.x, z: gz },
				{ x: gx, z: gz }
			];
	}
	const b = laneOf(w.zs, w.zw, p.z, kerb); // on a street along x
	if (b >= 0) {
		const iFrom = nearest(w.xs, p.x);
		if (runOpen(w, false, b, iFrom, goal.i) && runOpen(w, true, goal.i, b, goal.j))
			return [
				{ x: gx, z: p.z },
				{ x: gx, z: gz }
			];
	}
	return null;
}

const pathLength = (p: { x: number; z: number }, legs: readonly { x: number; z: number }[]) => {
	let d = 0,
		at = p;
	for (const q of legs) {
		d += Math.abs(q.x - at.x) + Math.abs(q.z - at.z);
		at = q;
	}
	return d;
};

/**
 * Where it walks to with a reason (#1395), if anywhere: the intersection
 * short of `target` (`close`) or off its side (`flank`), reachable by the
 * streets from where it stands. Null: nothing worth the walk.
 */
export function pickGoal(
	w: RoamWorld,
	at: Vec3,
	target: Vec3,
	flank: boolean,
	side: number,
	t: BossTuning = BOSS_MOVES
): { goal: Vec3; why: 'close' | 'flank' } | null {
	const dx = target.x - at.x,
		dz = target.z - at.z;
	const d = Math.hypot(dx, dz);
	if (d > t.sense || d < 1e-6) return null;
	const ux = dx / d,
		uz = dz / d;
	const far = flank
		? { x: target.x - uz * side * t.flankOff, z: target.z + ux * side * t.flankOff }
		: {
				x: target.x - ux * Math.min(t.closeStop, d),
				z: target.z - uz * Math.min(t.closeStop, d)
			};
	// The intersection one walk reaches (a block or so) nearest that point.
	const reach = (t.walkSpeed * t.walkMs[0]) / 1000;
	let best: { x: number; z: number } | null = null;
	let bestD = Infinity;
	for (let i = 0; i < w.xs.length; i++) {
		const gx = w.xs[i]!;
		if (Math.abs(gx - at.x) > reach) continue;
		for (let j = 0; j < w.zs.length; j++) {
			const gz = w.zs[j]!;
			const walk = Math.abs(gx - at.x) + Math.abs(gz - at.z);
			if (walk > reach || walk < t.minWalk) continue;
			const off = Math.hypot(gx - far.x, gz - far.z);
			if (off >= bestD) continue;
			const legs = streetWalk(w, at, { i, j }, t.kerb);
			if (!legs || pathLength(at, legs) > reach) continue;
			best = legs[legs.length - 1]!;
			bestD = off;
		}
	}
	if (!best) return null;
	return { goal: { x: best.x, y: 0, z: best.z }, why: flank ? 'flank' : 'close' };
}

/** Whether nothing the contact step would throw her out of (#3104) is in her way straight up or down. */
const openTo = (w: RoamWorld, at: { x: number; z: number }, from: number, to: number) =>
	!thrownTo(w.occluders, 'miriya', at, from, to);

/** `from` a tick on toward the height `y`: straight there, or with something in her way (#3104), level and out from it at a walk. */
function upOrDown(w: RoamWorld, from: Vec3, y: number, t: BossTuning, dt: number): Vec3 {
	const past = thrownTo(w.occluders, 'miriya', from, from.y, y);
	if (!past) return { x: from.x, y, z: from.z };
	const dx = past.x - from.x,
		dz = past.z - from.z;
	const k = Math.min(1, (t.walkSpeed * dt) / Math.hypot(dx, dz));
	return { x: from.x + dx * k, y: from.y, z: from.z + dz * k };
}

/** Whether she can come straight down on the street from `at`: nothing over it, and room to stand on it (#3104). */
const landsAt = (w: RoamWorld, at: Vec3, t: BossTuning) =>
	openTo(w, at, at.y, t.stand) &&
	clearAt(w.occluders, 'miriya', { x: at.x, y: t.stand, z: at.z }, t.stand);

/**
 * The nearest spot on the street she can walk straight to and take off from
 * (#3104), searched outward in rings from `p`; null for none in reach.
 */
export function wayOut(
	w: RoamWorld,
	p: { x: number; z: number },
	t: BossTuning = BOSS_MOVES
): Vec3 | null {
	const { ring, reach } = t.wayOut;
	const stands = (x: number, z: number) =>
		clearAt(w.occluders, 'miriya', { x, y: t.stand, z }, t.stand);
	for (let r = ring; r <= reach; r += ring) {
		const n = Math.max(8, Math.ceil((2 * Math.PI * r) / ring));
		for (let a = 0; a < n; a++) {
			const ux = Math.sin((a / n) * 2 * Math.PI),
				uz = Math.cos((a / n) * 2 * Math.PI);
			const at = { x: p.x + ux * r, y: 0, z: p.z + uz * r };
			if (!onStreet(w, at.x, at.z, 0) || overLot(w, at)) continue;
			if (!openTo(w, at, t.stand, t.liftTo)) continue;
			let walks = true;
			for (let d = ring; walks && d <= r; d += ring) walks = stands(p.x + ux * d, p.z + uz * d);
			if (walks) return at;
		}
	}
	return null;
}

/**
 * The boss's own step (#1395), after its roam: `was` before the step, `out`
 * what the roam made of it, `target` what it fights (passed in: never "the
 * player"). It lands and walks, or backs away firing its swarm; the roam's
 * own movement gives way to both, its guns do not.
 */
export function stepBoss(
	was: Lead,
	out: RoamStep,
	target: Quarry,
	w: RoamWorld,
	t: BossTuning,
	dtMs: number,
	salt = 0
): RoamStep {
	const lead = out.lead;
	const roam = lead.roam;
	if (!roam || isDown(lead.health)) return out;
	let b: BossMoves = was.boss ?? createBoss(w.seed, salt, t);
	let seed = b.seed;
	const r = () => {
		const [v, s] = draw(seed);
		seed = s;
		return v;
	};
	const dt = dtMs / 1000;
	const from = was.position;
	let position = lead.position;
	let velocity = roam.velocity;
	let orientation = lead.orientation;
	let moving = lead.moving;
	let driven = false;
	const shots: RoamShot[] = [];
	const shells: Shell[] = [];
	// Out of her sight, her target is where she last had it; a lock outlives even
	// that lead, and fires where it was taken. Null: she knows of nowhere.
	const had =
		!roam.alert || roam.alert.sees
			? target.position
			: (roam.alert.at ?? (b.bay === 'lock' || b.bay === 'away' ? b.lockedAt : null));
	// With nowhere to aim she faces on the way she does.
	const ahead = rotateVector(lead.orientation, { x: 0, y: 0, z: 1 });
	const goal = had ?? { x: from.x + ahead.x, y: from.y, z: from.z + ahead.z };
	const range = Math.hypot(goal.x - from.x, goal.y - from.y, goal.z - from.z);
	const spotted = !roam.alert || roam.alert.state === 'spotted';

	// --- Its swarm ---
	// Its barrage (#1953): the endless boss's bay holds more salvos as the waves climb, after the one lock.
	const barrage = t.salvo * Math.max(1, Math.floor(lead.bay ?? 1));
	let { bay, bayMs, queue, rippleMs, retreat, locks, salvos, lockedAt } = b;
	const room = t.ceiling - from.y >= (t.retreat.up * t.retreatMs) / 1000;
	if (bay === 'loaded') {
		if (
			healthFraction(lead.health) <= t.threshold &&
			spotted &&
			had &&
			room &&
			range >= t.range[0] &&
			range <= t.range[1]
		) {
			bay = 'lock';
			bayMs = t.lockMs;
			locks++;
			lockedAt = had;
		}
	} else if (bay === 'lock') {
		bayMs -= dtMs;
		if (bayMs <= 0) {
			// Away: back from the target and up, wherever it stood.
			const dx = from.x - goal.x,
				dz = from.z - goal.z;
			const d = Math.hypot(dx, dz);
			const ux = d > 1e-6 ? dx / d : -ahead.x,
				uz = d > 1e-6 ? dz / d : -ahead.z;
			bay = 'away';
			bayMs = Math.max(t.retreatMs, barrage * t.rippleMs);
			queue = barrage;
			rippleMs = 0;
			retreat = { x: ux * t.retreat.back, y: t.retreat.up, z: uz * t.retreat.back };
		}
	}
	if (bay === 'away' && retreat) {
		driven = true;
		const back = { x: from.x + retreat.x * dt, z: from.z + retreat.z * dt };
		// Under a deck she backs out level, and climbs once she is clear of it (#3104).
		const up = Math.min(t.ceiling, from.y + retreat.y * dt);
		// Where she stands too: backing into a wall, she stays there.
		const open = openTo(w, back, from.y, up) && openTo(w, from, from.y, up);
		const y = open ? up : from.y;
		position = { ...back, y };
		velocity = y === from.y ? { ...retreat, y: 0 } : retreat;
		moving = true;
		orientation = yawQuat(goal.x - position.x, goal.z - position.z, orientation);
		// Its feet leave the street: the salvo takes it up.
		if (b.feet !== 'air') b = { ...b, feet: 'air', goal: null, why: null, heldMs: 0 };
		rippleMs -= dtMs;
		while (queue > 0 && rippleMs <= 0) {
			if (queue === barrage) salvos++;
			const muzzle = { x: position.x, y: position.y + 2, z: position.z };
			const a = r() * Math.PI * 2,
				k = Math.sqrt(r()) * t.scatter;
			const aim = { x: goal.x + Math.cos(a) * k, y: goal.y, z: goal.z + Math.sin(a) * k };
			const to = landing(w, muzzle, aim);
			const dist = Math.hypot(to.x - muzzle.x, to.y - muzzle.y, to.z - muzzle.z);
			const travelMs = (dist / t.missileSpeed) * 1000;
			shots.push({ from: muzzle, to, travelMs, lands: 'world', kind: 'cannon' });
			shells.push({ leftMs: travelMs, at: to, missile: { from: muzzle, travelMs } });
			queue--;
			rippleMs += t.rippleMs;
		}
		bayMs -= dtMs;
		if (bayMs <= 0 && queue === 0) {
			bay = 'reload';
			bayMs = t.reloadMs;
			retreat = null;
			// Still under a deck (#3104): down on her feet, to walk out before the roam climbs with her.
			if (!openTo(w, position, position.y, Math.max(position.y, t.liftTo)))
				b = { ...b, feet: 'landing' };
		}
	} else if (bay === 'reload') {
		bayMs -= dtMs;
		if (bayMs <= 0) {
			bay = 'loaded';
			bayMs = 0;
		}
	}

	// --- Its feet ---
	let { feet, feetMs, why, heldMs, stride, upright } = b;
	let walkTo = b.goal;
	const ground = t.stand;
	if (!driven) {
		if (feet === 'air') {
			feetMs -= dtMs;
			if (feetMs <= 0 && bay !== 'lock') {
				const flank = r() < t.flankShare;
				const side = r() < 0.5 ? -1 : 1;
				// No lead: only a target past the prowl's reach draws her back toward it (#691).
				const off = Math.hypot(target.position.x - from.x, target.position.z - from.z);
				const drifts = off > (target.afoot ? ROAM.prowl : ROAM.prowlArmed);
				const toward = had ?? (drifts ? target.position : null);
				const picked =
					!toward || overLot(w, from) || !landsAt(w, from, t)
						? null
						: pickGoal(w, from, toward, flank, side, t);
				if (picked) {
					feet = 'landing';
					walkTo = picked.goal;
					why = picked.why;
					heldMs = 0;
				} else feetMs = t.retryMs;
			}
		}
		if (feet === 'landing') {
			driven = true;
			position = upOrDown(w, from, Math.max(ground, from.y - t.descend * dt), t, dt);
			velocity = scale(sub(position, from), 1 / dt);
			moving = true;
			if (walkTo) orientation = yawQuat(walkTo.x - from.x, walkTo.z - from.z, orientation);
			if (position.y <= ground + 1e-6) {
				feet = 'afoot';
				feetMs = t.walkMs[0] + r() * (t.walkMs[1] - t.walkMs[0]);
			}
		} else if (feet === 'afoot') {
			driven = true;
			feetMs -= dtMs;
			const legs = !walkTo
				? null
				: why === 'clear'
					? [walkTo]
					: streetWalk(w, from, { i: nearest(w.xs, walkTo.x), j: nearest(w.zs, walkTo.z) }, t.kerb);
			let p = { x: from.x, z: from.z };
			let step = t.walkSpeed * dt;
			let walked = 0;
			if (legs) {
				for (const q of legs) {
					const dx = q.x - p.x,
						dz = q.z - p.z;
					const d = Math.abs(dx) + Math.abs(dz);
					if (d < 1e-6) continue;
					const go = Math.min(step, d);
					p = { x: p.x + (dx / d) * go, z: p.z + (dz / d) * go };
					walked += go;
					step -= go;
					if (step <= 1e-9) break;
				}
			}
			position = { x: p.x, y: ground, z: p.z };
			velocity = { x: (p.x - from.x) / dt, y: 0, z: (p.z - from.z) / dt };
			moving = walked > 1e-6;
			stride += walked;
			if (moving) orientation = yawQuat(p.x - from.x, p.z - from.z, orientation);
			else orientation = yawQuat(goal.x - p.x, goal.z - p.z, orientation);
			const there = !legs || (walkTo && Math.hypot(walkTo.x - p.x, walkTo.z - p.z) < 0.5);
			if (there || why === 'clear') heldMs += dtMs;
			if (why === 'clear' || feetMs <= 0 || heldMs >= t.holdMs) {
				// Something over her head (#3104): out from under it first, choosing her way again if it takes long.
				if (openTo(w, p, ground, t.liftTo)) feet = 'lifting';
				else if (why !== 'clear' || heldMs >= t.holdMs) {
					walkTo = wayOut(w, p, t);
					why = walkTo ? 'clear' : null;
					heldMs = 0;
					// No way out near: she stands a while, and looks again.
					if (!walkTo) feetMs = t.retryMs;
				}
			}
		} else if (feet === 'lifting') {
			driven = true;
			position = upOrDown(w, from, from.y + t.ascend * dt, t, dt);
			velocity = scale(sub(position, from), 1 / dt);
			moving = true;
			if (position.y >= t.liftTo) {
				feet = 'air';
				feetMs = t.airMs[0] + r() * (t.airMs[1] - t.airMs[0]);
				walkTo = null;
				why = null;
				heldMs = 0;
			}
		}
	}
	// It stands up as it comes down, and leans back into flight as it goes up.
	const standing = feet === 'landing' || feet === 'afoot';
	upright = Math.min(1, Math.max(0, upright + ((standing ? 1 : -1) * dtMs) / t.uprightMs));

	b = {
		seed,
		feet,
		feetMs,
		goal: walkTo,
		why,
		heldMs,
		stride,
		upright,
		bay,
		bayMs,
		queue,
		rippleMs,
		retreat,
		locks,
		salvos,
		lockedAt
	};
	const nowRoam = {
		...roam,
		...(driven ? { velocity } : {}),
		...(shells.length ? { shells: [...roam.shells, ...shells] } : {})
	};
	return {
		...out,
		lead: {
			...lead,
			...(driven ? { position, orientation, moving, before: from } : {}),
			roam: nowRoam,
			boss: b
		},
		shots: shots.length ? [...out.shots, ...shots] : out.shots
	};
}
