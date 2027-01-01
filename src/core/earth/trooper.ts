/**
 * The Invid Shock Trooper (#3425, #3732): mostly walks the town like a Scout, takes flight
 * to cover longer distances, and uses brief underground burrows to ambush when the player
 * is far away.
 *
 * By Decision 0021 it is given senses, things it can do and things it cares about:
 *
 * - **What it senses.** Under the ground, shaking and nothing else (`Shake`): running
 *   feet, a Cyclone's engine, its armour on the move, a blast. Up top, its eye
 *   (guide/skill `INVID_TROOPER`) and active protoculture (./feel).
 * - **What it knows.** Where it last felt or saw its quarry and which way that was
 *   going, or where somebody over it pointed (./invidOrders). Never where a quarry it
 *   can neither feel nor see has gone.
 * - **What it can do.** Walk anywhere on open ground (./openGround), skirt round a
 *   Flower of Life for a clear line (#3586), fire bursts of glowing discs from its two
 *   plasma cannons (./invidDiscs), take flight on its back thruster for longer trips
 *   (./scoutFly), and make brief underground trips under soft ground (./softGround)
 *   pushing up a ridge before surfacing. Up close, take hold of somebody on foot and throw
 *   them (#4073, ./trooperGrab).
 * - **What it cares about.** Staying above ground to fight and pursue while the player
 *   is nearby, patrolling on foot like a Scout, flying to close longer gaps, and only
 *   burrowing again when the player is far away (with hysteresis and cooldown so distance
 *   jitter near the threshold never causes repeated surfacing and diving).
 *
 * It never comes up without a ridge and then a swell of the ground, a second of it; told to
 * by the Regis (`toldToRise`, #4338), with the swell alone.
 * Nor nearer its quarry than `near`, nor burrows while the player is nearby: those are
 * this module's rules for it (`crowded`, `quarryAt`), as where a wave comes down is
 * ./skyfall's, and tell it nothing about where an unseen quarry is.
 *
 * It is one of `Run.scouts`, by `kind`, its own state on its record (`Scout.trooper`).
 * Its quarry is handed to `stepTrooper`. Engine-free, on the fixed tick, nothing random.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { isSmoking, TIERS } from '../combat/damage';
import {
	ALERT,
	clearLine,
	createAlert,
	stepAlert,
	type Alert,
	type AlertTuning
} from '../guide/alert';
import { INVID_TROOPER } from '../guide/skill';
import { clamp, type Quat, type Vec3 } from '../math';
import { BLEED } from './bleed';
import { feltFrom, type Pulse } from './feel';
import { holdsFire, type Shelter } from './flowers';
import { clearOfFall, shakenBy, type Rumble } from './houseHarm';
import { discGun, stepDiscGun, type DiscGun } from './invidDiscs';
import { outwards, RINGS } from './land';
import { stepOn, type OpenGround, type Spot } from './openGround';
import {
	bleeding,
	HIDING,
	LEFT_ALONE,
	landsBy,
	scoutAt,
	scoutUp,
	stepKnocked,
	TROOPER_EYE,
	TROOPER_SCALE,
	TROOPER_SIZE,
	unKnocked,
	type Place,
	type Scout,
	type ScoutMind,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';
import {
	dropOn,
	flightMs,
	flyOn,
	placed,
	roomAt,
	skyOpen,
	type FlyTuning,
	type Landing,
	type Sky,
	type Taken
} from './scoutFly';
import type { SoftGround } from './softGround';
import { trooperSky, trooperSoft } from './trooperGround';
import { GRAB, letGo, stepGrab, type Grab, type Grasp } from './trooperGrab';

export const TROOPER = {
	size: TROOPER_SIZE,
	/** What it takes to put down: two Scouts' worth. A mine right under it does it, or two seconds of the armour's guns. */
	health: 2 * TIERS.grunt,
	/** How far its feet are under the ground (m) when buried; above ground it stands at 0. */
	sunk: { under: 6.9 * TROOPER_SCALE, up: 0 },
	/** Climbing all the way out onto its feet, and digging back in from there (ms). */
	climbMs: 2000,
	/** m/s under the ground: on its rounds, and after somebody. A pilot's sprint, 8.5, just outruns it (#4163). */
	speed: { rounds: 5.6, hunt: 8.4 },
	/** Scout-like ground walking speeds (m/s): patrolling, searching, chasing, and hurrying over bare sand (#3732). */
	walk: { rounds: 4.16, search: 4.8, chase: 5.76, sand: 8.8 },
	accel: 14,
	brake: 26,
	/** m/s up or down as it steps over a car or a pile. */
	climb: 6,
	/** Radians a second it turns: walking, and braced while aiming/firing. */
	turn: 3.2,
	turnFire: 2.0,
	about: 0.25,
	/** One footfall every this many metres on foot. */
	stride: 2 * TROOPER_SCALE,
	/** Flight for longer trips (#3732): brisker than walking, then lands and resumes walking. */
	fly: {
		/** Takes flight when the ground trip is at least this long (m). */
		minDist: 65,
		/** Furthest one flight hop covers (m), so it lands and resumes walking on very long crossings. */
		maxHop: 115,
		/** Stops this far short of a known quarry/lead when flying to pursue (m). */
		standOff: 20,
		/** Minimum straight-line hop (m) so it never makes tiny hops on flat ground. */
		minHop: 18,
		speed: 12,
		climb: 6.4,
		sink: 4.16,
		accel: 12,
		swellMs: 700,
		outMs: 400,
		/** As long as its longest hop takes: slower since #4163, it reaches as far. */
		longestMs: 16_250,
		restMs: 22_000,
		clear: 2.0
	},
	/**
	 * Burrow rules (#3732): stays above ground while the player is nearby, only allowed to
	 * burrow again when the player is far away, with hysteresis + hold time + cooldown so
	 * small distance changes near the threshold never cause repeated surfacing and diving.
	 */
	burrow: {
		/** Player must be at least this far away (m) before a surfaced Trooper may burrow again. */
		far: 95,
		/** Inside this range (m), an early dig aborts and the far-latch clears (30 m hysteresis band). */
		near: 65,
		/** Player must remain >= `far` continuously for this long (ms) before burrowing. */
		holdMs: 3000,
		/** Minimum time spent above ground after surfacing before it may burrow again (ms). */
		upMs: 30_000,
		/** Brief cooldown after digging in before surfacing again (ms). */
		digRestMs: 2500,
		/** Maximum time spent underground per hunting trip (ms), keeping underground trips brief. */
		underMaxMs: 8000,
		/** Brief underground duration when patrolling with no lead (ms). */
		underRoamMs: 6500
	},
	/** The ground swells and spits dirt this long before it breaks out (ms). */
	swellMs: 1100,
	/** It comes up this far from where it has its quarry (m), and never nearer them than `near`. */
	spot: { near: 15, far: 25 },
	/** ...at least this far round from the way they were going (radians): beside them or behind. */
	round: (75 * Math.PI) / 180,
	/** Soft ground it needs round it to come up or burrow (m), and the ridge it always pushes up to there first (m). */
	room: 3 * TROOPER_SCALE,
	ridge: 9,
	/** Two of them come up this far from each other, and one this far from where it last did (m). */
	apart: 11,
	/** Above-ground firing: closes into `ideal`, fires up to `far`, never crowds closer than `stand` (m), rests between bursts (ms). */
	fire: { stand: 7, ideal: 22, far: 48, restMs: 2400, hurtRestMs: 1200 },
	/** At a patrol/search spot inside this (m), where it looks about this long (ms). */
	there: 1.4,
	dwellMs: { rounds: 1400, search: 900 },
	/** Looking about at a spot, sweeps this far either side (radians), once every this many ms. */
	sweep: { wide: 0.75, everyMs: 2200 },
	/** Skirting round a Flower of Life (#3586): kept this far off the quarry, stepping round by `step` radians. */
	skirt: { near: 10, far: 28, step: 0.3 },
	/** What it felt or was told, it gives up on after this long (ms). */
	forgetMs: 25_000,
	/** It works out where to go this often (ms). */
	thinkMs: 250,
	/** Its underground rounds keep this far in (m, land `outwards`). */
	rounds: RINGS.green[1],
	/** Its eye over its feet, and its two barrels: how far to each side of its middle, up from its feet and ahead (m). */
	eye: TROOPER_EYE,
	barrels: {
		side: 2.015 * TROOPER_SCALE,
		up: 5.37 * TROOPER_SCALE,
		ahead: 1.15 * TROOPER_SCALE
	},
	/** It fires at this far over its quarry's soles (m). */
	at: 1.1
} as const;

const TROOPER_FLY: FlyTuning = {
	speed: TROOPER.fly.speed,
	climb: TROOPER.fly.climb,
	sink: TROOPER.fly.sink,
	accel: TROOPER.fly.accel,
	clear: TROOPER.fly.clear,
	longestMs: TROOPER.fly.longestMs,
	feet: 3.3 * TROOPER_SCALE,
	legsMs: 1200,
	letGo: 0,
	fall: 20
};

export type TrooperPhase = 'under' | 'swell' | 'climb' | 'up' | 'dig';

/** Where it is going to come up, and where its ridge there starts from. */
export interface Ambush {
	readonly at: Vec3;
	readonly from: Spot;
}

/** What is a Shock Trooper's own. */
export interface TrooperMind {
	readonly phase: TrooperPhase;
	readonly ms: number;
	/** How far its feet are under the ground (m), and were a step ago. */
	readonly sunk: number;
	readonly sunkBefore: number;
	/** It is shallow, and pushes the ground up over it. */
	readonly ridge: boolean;
	/** Metres of ridge since it was last deep. */
	readonly run: number;
	readonly spot: Ambush | null;
	/** Where it last came up. */
	readonly last: Spot | null;
	/** Which way its quarry was going (a unit), if it was. */
	readonly fled: Spot | null;
	/** Its lead as it picked the hiding place it is making for (`ScoutMind.place`): one that has moved on since is a new one. */
	readonly searches?: Spot;
	/** Ms until it can burrow again (above ground) or surface again (under ground). */
	readonly restMs: number;
	/** Ms until its plasma cannons can start another burst (above ground). */
	readonly fireRestMs: number;
	/** Ms the quarry has stayed beyond `burrow.far` continuously while above ground. */
	readonly farMs: number;
	/** Hysteresis latch between `burrow.near` and `burrow.far`. */
	readonly farLatch: boolean;
	readonly gun: DiscGun;
	/** What its gun is on, and how many bursts it has fired. */
	readonly target: Vec3 | null;
	readonly bursts: number;
	/** What it had left to lose a step ago. */
	readonly health: number;
	/** Its grab (#4073, ./trooperGrab), and the ms till it may try another. Absent: none, and at once. */
	readonly grab?: Grab;
	readonly grabRestMs?: number;
	/** The Regis has told it to rise (#4338), and it has not broken out yet. Absent: she has not. */
	readonly ordered?: true;
}

/** Something that shakes the ground, and how far off that is felt (m). */
export interface Shake {
	readonly at: Vec3;
	readonly reach: number;
}

export interface TrooperSenses {
	readonly shakes?: readonly Shake[];
	/** Protoculture at work, felt above ground (./feel). */
	readonly pulses?: readonly Pulse[];
	/** The rest of the Invid that are up. */
	readonly others?: readonly Scout[];
	/** Where the quarry actually is, for proximity rules (`crowded` & burrow distance): never used to navigate or aim. */
	readonly quarryAt?: Vec3;
	/** Whether a spot is too near its quarry to come up at: the place's own rule, nothing it knows. */
	readonly crowded?: (p: Spot) => boolean;
	readonly fallen?: (building: number) => boolean;
	readonly rumbles?: readonly Rumble[];
	/** Its own plants that it will not fire through (#3586, ./flowers). Absent: none. */
	readonly shelter?: Shelter;
	/** Its quarry as something to take hold of (#4073). Absent: it cannot. */
	readonly grasp?: Grasp | null;
}

/** What one did this step, besides what any of them does. */
export interface TrooperStep extends ScoutStep {
	/** The ground has begun to swell here; it has broken out here; it is digging in here. */
	readonly swells?: Vec3;
	readonly breaks?: Vec3;
	readonly digs?: Vec3;
	/** Its ridge has gone on another stretch, to here. */
	readonly ridged?: Vec3;
}

/** Its barrels, sat or stood as it is. */
export function barrelsAt(s: Scout): readonly Vec3[] {
	const { side, up, ahead } = TROOPER.barrels;
	const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
	const y = s.position.y + up - (s.trooper?.sunk ?? 0);
	return [-side, side].map((x) => ({
		x: s.position.x + sin * ahead + cos * x,
		y,
		z: s.position.z + cos * ahead - sin * x
	}));
}

/** One under the ground at `spot`, on its rounds, knowing nothing; `standing`: on it, about to dig in. */
export function trooperAt(
	w: ScoutWorld,
	spot: Spot,
	heading: number,
	id = 1,
	standing = false,
	fallen?: (building: number) => boolean
): Scout {
	const s = scoutAt(w, spot, heading, id, fallen);
	const sunk = standing ? 0 : TROOPER.sunk.under;
	return {
		...s,
		kind: 'shockTrooper',
		health: { max: TROOPER.health, left: TROOPER.health },
		trooper: {
			phase: standing ? 'dig' : 'under',
			ms: 0,
			sunk,
			sunkBefore: sunk,
			ridge: false,
			run: 0,
			spot: null,
			last: null,
			fled: null,
			restMs: 0,
			fireRestMs: 0,
			farMs: 0,
			farLatch: standing,
			gun: discGun(),
			target: null,
			bursts: 0,
			health: TROOPER.health
		}
	};
}

/**
 * `s` told by the Regis to rise (#4338, ./regis `obeyed`): under the ground, it comes up where
 * it lies or at the nearest ground it can, its own timers and its ridge aside. Any other, as it was.
 */
export function toldToRise(s: Scout): Scout {
	const { trooper, mind } = s;
	if (!trooper || !scoutUp(s)) return s;
	if (trooper.phase === 'swell') return { ...s, trooper: { ...trooper, ordered: true } };
	if (trooper.phase !== 'under') return s;
	// Wherever it was making for, it looks for somewhere nearer.
	const now = { ...mind, way: [], thinkMs: 0 };
	return { ...s, mind: now, trooper: { ...trooper, ordered: true, spot: null } };
}

/** Its eye in guide/alert's words. */
const EYES: AlertTuning = { ...ALERT, ...INVID_TROOPER, lookMs: 0 };
const NOBODY: ScoutQuarry = { position: { x: 1e9, y: 0, z: 0 }, afoot: true };

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);
const upright = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const WAYS = 16;
const round = (p: Spot, a: number, by: number): Spot => ({
	x: p.x + Math.sin(a) * by,
	z: p.z + Math.cos(a) * by
});
const sweeping = (ms: number) =>
	Math.sin((ms / TROOPER.sweep.everyMs) * 2 * Math.PI) * TROOPER.sweep.wide;
const wayLength = (from: Spot, way: readonly Spot[]) =>
	way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : from), 0);

/** The nearest of `shakes` it feels from `here`. */
function feels(here: Vec3, shakes: readonly Shake[]): Shake | null {
	let best: Shake | null = null;
	let least = Infinity;
	for (const s of shakes) {
		const d = Math.hypot(s.at.x - here.x, s.at.y - here.y, s.at.z - here.z);
		if (d > s.reach || d >= least) continue;
		best = s;
		least = d;
	}
	return best;
}

const yards = new WeakMap<ScoutWorld['places'], readonly number[]>();
/** Which of the Scouts' places it goes round underground: those of the town it can lie under. */
function softRoundsOf({ places }: ScoutWorld, soft: SoftGround): readonly number[] {
	let mine = yards.get(places);
	if (!mine) {
		mine = places.rounds.flatMap((p, k) =>
			p.plant === undefined && outwards(p.x, p.z) < TROOPER.rounds && soft.at(p, 1) ? [k] : []
		);
		yards.set(places, mine);
	}
	return mine;
}

const walkRounds = new WeakMap<ScoutWorld['places'], readonly number[]>();
/** Which of the Scouts' places it walks between above ground: all non-plant rounds (#3732). */
function walkRoundsOf({ places }: ScoutWorld): readonly number[] {
	let mine = walkRounds.get(places);
	if (!mine) {
		mine = places.rounds.flatMap((p, k) => (p.plant === undefined ? [k] : []));
		walkRounds.set(places, mine);
	}
	return mine;
}

/** The place on its rounds most worth going to: left long, not far, and none of the others' own. */
function nextRound(
	w: ScoutWorld,
	indices: readonly number[],
	speed: number,
	{ mind, position }: Pick<Scout, 'mind' | 'position'>,
	others: readonly Scout[]
): number | null {
	const taken = others.flatMap((s) => (s.trooper ? [s.mind.next] : []));
	let best: number | null = null;
	let most = -Infinity;
	for (const k of indices) {
		if (taken.includes(k) || k === mind.next) continue;
		const left = Math.min((mind.ms - mind.been[k]!) / 1000, 600);
		const worth = left - apart(w.places.rounds[k]!, position) / speed;
		if (worth <= most) continue;
		most = worth;
		best = k;
	}
	return best;
}

/** The hiding place nearest where it lost its quarry that it has not checked yet. */
function nextHiding(
	w: ScoutWorld,
	from: Spot,
	here: Spot,
	mind: ScoutMind,
	fled: Spot | null
): number | null {
	let best: number | null = null;
	let least = Infinity;
	w.places.hiding.forEach((p, k) => {
		const d = apart(p, from);
		if (d > HIDING.within || mind.looked.includes(k)) return;
		const aheadDot = fled && d > 1e-6 ? ((p.x - from.x) * fled.x + (p.z - from.z) * fled.z) / d : 0;
		const cost = d * HIDING.fromLost + apart(p, here) * HIDING.fromHere - aheadDot * HIDING.ahead;
		if (cost < least) {
			least = cost;
			best = k;
		}
	});
	return best;
}

/** Whether a spot is out in front of somebody going `fled`'s way. */
const ahead = ({ at, lead }: { readonly at: Spot; readonly lead: Spot }, fled: Spot | null) =>
	!!fled && Math.abs(wrap(toward(lead, at) - Math.atan2(fled.x, fled.z))) < TROOPER.round;

/** Whether `spot` will not do for somebody now at `lead`: too near them, too far, or in front. */
function misses(spot: Ambush, lead: Vec3, fled: Spot | null): boolean {
	const off = apart(spot.at, lead);
	const { near, far } = TROOPER.spot;
	return off < near || off > far || ahead({ at: spot.at, lead }, fled);
}

/**
 * Where it means to come up after somebody it has at `lead`: soft all round, beside or
 * behind the way they were going (`fled`), its ridge there on soft ground all the way. Of
 * those, one it could see them and fire from (`shelter`), near where it is already. Null: there is nowhere.
 */
export function ambush(
	w: ScoutWorld,
	soft: SoftGround,
	{
		here,
		lead,
		fled,
		taken,
		shelter
	}: {
		readonly here: Spot;
		readonly lead: Vec3;
		readonly fled: Spot | null;
		/** Where others mean to, and it last did. */
		readonly taken: readonly Spot[];
		readonly shelter?: Shelter | undefined;
	}
): Ambush | null {
	const { near, far } = TROOPER.spot;
	const from = toward(lead, here);
	const tries: { readonly p: Spot; readonly cost: number }[] = [];
	for (const off of [near + 1, (near + far) / 2, far - 1])
		for (let k = 0; k < WAYS; k++) {
			const a = from + (k / WAYS) * 2 * Math.PI;
			const p = round(lead, a, off);
			if (ahead({ at: p, lead }, fled)) continue;
			if (taken.some((q) => apart(p, q) < TROOPER.apart)) continue;
			tries.push({ p, cost: apart(here, p) });
		}
	tries.sort((a, b) => a.cost - b.cost);
	let blind: Ambush | null = null;
	for (const { p } of tries) {
		if (!soft.at(p, TROOPER.room)) continue;
		const run = runIn(soft, p, here);
		if (!run) continue;
		const at = { x: p.x, y: soft.ground.height(p.x, p.z), z: p.z };
		const spot = { at, from: run };
		const eye = { ...at, y: at.y + TROOPER.eye };
		if (!shelter?.(p, lead) && clearLine(w.sight, eye, { ...lead, y: lead.y + TROOPER.at }))
			return spot;
		blind ??= spot;
	}
	return blind;
}

/**
 * Nearest soft spot to surface on when an underground trip reaches its brief cap (#3732):
 * soft all round with a valid ridge run-in, not crowded, favoring the direction toward `aim`,
 * falling back to the nearest soft yard if no radial probe hits soft ground.
 */
function emerge(
	w: ScoutWorld,
	soft: SoftGround,
	here: Spot,
	aim: Spot,
	taken: readonly Spot[],
	crowded: (p: Spot) => boolean
): Ambush | null {
	const heading = apart(here, aim) > 1 ? toward(here, aim) : 0;
	for (const dist of [12, 18, 26, 36, 50, 75, 110]) {
		for (let k = 0; k < WAYS; k++) {
			const a = heading + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / WAYS);
			const p = round(here, a, dist);
			if (crowded(p) || taken.some((q) => apart(p, q) < TROOPER.apart)) continue;
			if (!soft.at(p, TROOPER.room)) continue;
			const run = runIn(soft, p, here);
			if (!run) continue;
			return { at: { x: p.x, y: soft.ground.height(p.x, p.z), z: p.z }, from: run };
		}
	}
	// Fallback: nearest soft yard in the town that has room and a ridge run-in, preferring untaken ones.
	const yards = softRoundsOf(w, soft)
		.map((k) => w.places.rounds[k]!)
		.sort((a, b) => apart(here, a) - apart(here, b));
	for (const skipTaken of [true, false]) {
		for (const p of yards) {
			if (crowded(p) || (skipTaken && taken.some((q) => apart(p, q) < TROOPER.apart))) continue;
			if (!soft.at(p, TROOPER.room)) continue;
			const run = runIn(soft, p, here);
			if (!run) continue;
			return { at: { x: p.x, y: soft.ground.height(p.x, p.z), z: p.z }, from: run };
		}
	}
	return null;
}

/** The nearest ground to come up through there is, by a few metres, told to rise (#4338): no ridge first. Null: none that near. */
function nearby(
	soft: SoftGround,
	here: Spot,
	taken: readonly Spot[],
	crowded: (p: Spot) => boolean
): Ambush | null {
	for (let off = 1.5; off < 12; off += 1.5)
		for (let k = 0; k < WAYS; k++) {
			const p = round(here, (k / WAYS) * 2 * Math.PI, off);
			if (crowded(p) || taken.some((q) => apart(p, q) < TROOPER.apart)) continue;
			if (soft.at(p, TROOPER.room))
				return { at: { x: p.x, y: soft.ground.height(p.x, p.z), z: p.z }, from: p };
		}
	return null;
}

/** Where its ridge to `p` starts from, on the side it comes from if it can: soft (wide enough for a ridge) from there on. */
function runIn(soft: SoftGround, p: Spot, here: Spot): Spot | null {
	const from = toward(p, here);
	for (let k = 0; k < WAYS; k++) {
		const a = from + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / WAYS);
		const q = round(p, a, TROOPER.ridge + 1);
		if (soft.along(q, p, 0.6)) return q;
	}
	return null;
}

/** Where it goes for a clear shot at `at` past a Flower of Life (#3586); null if they are inside the vines. */
function clearOf(ground: OpenGround, here: Spot, at: Vec3, shelter: Shelter): Spot | null {
	const turns = Math.round(Math.PI / TROOPER.skirt.step);
	for (let k = 1; k <= turns; k++)
		for (const by of [k, -k]) {
			const p = skirting(here, at, by);
			if (apart(ground.free(p), p) >= 0.05) continue;
			const y = ground.height(p.x, p.z);
			const pos = { x: p.x, y, z: p.z };
			const barrels = barrelsAt({ position: pos, heading: toward(p, at) } as Scout);
			if (!holdsFire(shelter, [pos, ...barrels], [at])) return p;
		}
	return null;
}
function skirting(here: Spot, at: Spot, by: number): Spot {
	const { near, far, step } = TROOPER.skirt;
	const off = clamp(apart(here, at), near, far);
	const a = toward(at, here) + by * step;
	return { x: at.x + Math.sin(a) * off, z: at.z + Math.cos(a) * off };
}
function roundOn(ground: OpenGround, here: Spot, at: Spot): Spot | null {
	for (const by of [2, 3, 4, 1]) {
		const p = skirting(here, at, by);
		if (apart(ground.free(p), p) < 0.05) return p;
	}
	return null;
}

/** `s` with nothing of its flight or its roof on it, for this step to say again. */
function unroofed(s: Scout): Scout {
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.flight;
	delete out.roof;
	delete out.flyMs;
	return out;
}

const roofOf = (sky: Sky, p: Spot | Vec3): number | undefined =>
	'y' in p ? sky.roofUnder(p) : undefined;
const under = (sky: Sky, p: Vec3): number => {
	const roof = sky.roofUnder(p);
	return (roof === undefined ? sky.ground : sky.roof(roof)!).height(p.x, p.z);
};

/**
 * Picks a flight landing spot when the Shock Trooper has a long trip to make (#3732) or
 * needs to change levels (onto/off a roof). Returns null when walking is better.
 */
function trooperFlightTo(
	sky: Sky,
	{
		here,
		on,
		goal,
		way,
		standOff,
		taken
	}: {
		readonly here: Vec3;
		readonly on: number | undefined;
		readonly goal: Spot | Vec3;
		readonly way: readonly Spot[];
		readonly standOff: number;
		readonly taken: readonly Taken[];
	}
): Landing | null {
	if (!skyOpen(sky, here, on)) return null;
	const goalRoof = roofOf(sky, goal);
	const sameLevel = on === goalRoof;
	const direct = apart(here, goal);
	const walkDist = way.length ? wayLength(here, way) : direct;
	if (sameLevel && Math.max(direct, walkDist) < TROOPER.fly.minDist) return null;

	const { maxHop, minHop, longestMs } = TROOPER.fly;
	const trySpot = (candidate: Landing): Landing | null => {
		if (sameLevel && apart(here, candidate) < minHop) return null;
		const spot = roomAt(sky, candidate, taken);
		if (!spot) return null;
		if (sameLevel && apart(here, spot) < minHop) return null;
		return flightMs(sky, here, spot, TROOPER_FLY) <= longestMs ? spot : null;
	};

	// Onto a roof when the goal is up there and reachable.
	if (goalRoof !== undefined && direct <= maxHop) {
		const r = sky.roof(goalRoof);
		if (r) {
			const landed = trySpot({ ...r.free(goal), roof: goalRoof });
			if (landed) return landed;
		}
	}
	// Off a roof to open ground toward the goal.
	if (on !== undefined && goalRoof === undefined) {
		const hop = Math.min(Math.max(0, direct - standOff), maxHop);
		const a = direct > 1e-6 ? toward(here, goal) : 0;
		for (const d of [hop, hop * 0.6, 8]) {
			const p = sky.ground.free(round(here, a, d));
			const spot = roomAt(sky, p, taken);
			if (spot && flightMs(sky, here, spot, TROOPER_FLY) <= longestMs) return spot;
		}
		return null;
	}
	// Long ground trip: fly a hop toward the goal (stopping `standOff` short of a quarry/lead).
	const want = Math.min(Math.max(0, direct - standOff), maxHop);
	const a = direct > 1e-6 ? toward(here, goal) : 0;
	for (const scale of [1, 0.72, 0.48]) {
		const d = want * scale;
		if (d < minHop) continue;
		const p = sky.ground.free(round(here, a, d));
		const landed = trySpot(p);
		if (landed) return landed;
	}
	return null;
}

/** One killed: falls if in the air or on a fallen roof, otherwise lies where it fell. */
function dead(
	was: Scout,
	own: TrooperMind,
	w: ScoutWorld,
	dtMs: number,
	fallen?: (building: number) => boolean
): TrooperStep {
	const { position } = was;
	const before = { position, heading: was.heading };
	const gone = was.roof !== undefined && !!fallen?.(was.roof);
	const falls = was.flight?.phase === 'air' || was.drop !== undefined || gone;
	if (was.fell && !falls) return { scout: was };
	const { drop, ...rest } = unKnocked(unroofed(was));
	const trooper: TrooperMind = {
		...letGo(own),
		...{ sunkBefore: own.sunk, gun: discGun(), ridge: false }
	};
	const still: Scout = { ...rest, before, speed: 0, trooper, fell: true };
	const kept = was.roof === undefined || gone ? {} : { roof: was.roof };
	const first = was.fell ? {} : { down: position };
	if (!falls || drop === 0) return { ...bleeding(was, { ...still, ...kept }, w, dtMs), ...first };
	const sky = trooperSky(w, fallen);
	const fell = dropOn(sky, position, drop ?? 0, dtMs);
	const now: Scout = {
		...still,
		position: fell.position,
		drop: fell.drop,
		...(fell.down && fell.roof !== undefined ? { roof: fell.roof } : {})
	};
	return {
		...bleeding(was, now, w, dtMs, { ...fell.position, y: under(sky, fell.position) }),
		...first,
		...(fell.down ? { step: fell.position, landed: { at: fell.position, speed: fell.hit } } : {})
	};
}

/** One fixed step of `was` in `w`, after `quarry` (null: nobody it could see). */
export function stepTrooper(
	was: Scout,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	senses: TrooperSenses = {}
): TrooperStep {
	const before = { position: was.position, heading: was.heading };
	const own = was.trooper!;
	if (!scoutUp(was)) return dead(was, own, w, dtMs, senses.fallen);
	const now: Scout = {
		...was,
		before,
		mind: { ...was.mind, ms: was.mind.ms + dtMs, thinkMs: was.mind.thinkMs - dtMs }
	};
	const mine: TrooperMind = {
		...own,
		ms: own.ms + dtMs,
		sunkBefore: own.sunk,
		restMs: Math.max(0, own.restMs - dtMs),
		fireRestMs: Math.max(0, own.fireRestMs - dtMs),
		health: was.health.left,
		...(own.grabRestMs ? { grabRestMs: Math.max(0, own.grabRestMs - dtMs) } : {})
	};
	if (was.knocked && mine.phase !== 'under' && mine.phase !== 'swell') {
		const sky = trooperSky(w, senses.fallen);
		const on = was.roof !== undefined && sky.roof(was.roof) ? was.roof : undefined;
		const ground = on === undefined ? sky.ground : sky.roof(on)!;
		const dt = dtMs / 1000;
		const speed = Math.hypot(was.knocked.vx, was.knocked.vz);
		const to = { x: was.position.x + was.knocked.vx * dt, z: was.position.z + was.knocked.vz * dt };
		const stepped = speed > 1e-6 ? stepOn(ground, was.position, to, speed * dt) : was.position;
		const spot =
			mine.sunk > 0.1
				? trooperSoft(w, senses.fallen).at(stepped, 0.6)
					? stepped
					: was.position
				: stepped;
		const position = {
			x: spot.x,
			y: eased(was.position.y, ground.height(spot.x, spot.z), TROOPER.climb * dt),
			z: spot.z
		};
		const next = stepKnocked(was.knocked, dtMs);
		const scout: Scout = {
			...unKnocked(unroofed(now)),
			position,
			speed: 0,
			trooper: { ...letGo(mine), gun: discGun(), ridge: false },
			...(on === undefined ? {} : { roof: on }),
			...(next ? { knocked: next } : {})
		};
		return bleeding(was, scout, w, dtMs);
	}
	return mine.phase === 'under' || mine.phase === 'swell'
		? below(now, mine, w, dtMs, senses)
		: above(now, mine, quarry, w, dtMs, senses);
}

/** What it knows a step on, by what it feels through the ground. */
function felt(
	{ alert, position }: Scout,
	fled: Spot | null,
	shakes: readonly Shake[],
	dtMs: number
): { readonly alert: Alert; readonly fled: Spot | null } {
	const shake = feels(position, shakes);
	if (shake) {
		const { at } = alert;
		const [dx, dz] = at ? [shake.at.x - at.x, shake.at.z - at.z] : [0, 0];
		const gone = Math.hypot(dx, dz);
		// Two shakes running, a step on from each other: which way they go. A leap is somewhere else.
		const runs = alert.state === 'heard' && alert.ms === 0 && gone > 1e-3 && gone < 2;
		return {
			alert: { ...createAlert(), state: 'heard', at: shake.at },
			fled: runs ? { x: dx / gone, z: dz / gone } : gone > 2 ? null : fled
		};
	}
	if (alert.state === 'unaware') return { alert, fled };
	const ms = alert.ms + dtMs;
	if (ms > TROOPER.forgetMs) return { alert: createAlert(), fled: null };
	return { alert: { ...alert, state: 'heard', sees: false, seeMs: 0, ms }, fled };
}

/** `s`, under the ground, with `shakes` felt after it has moved. */
export function shaken(s: Scout, shakes: readonly Shake[]): Scout {
	const { trooper } = s;
	if (!trooper || !scoutUp(s) || (trooper.phase !== 'under' && trooper.phase !== 'swell')) return s;
	const { alert, fled } = felt(s, trooper.fled, shakes, 0);
	return { ...s, alert, trooper: { ...trooper, fled } };
}

/** Under the ground: brief digging trip, or with the ground swelling over it. */
function below(
	was: Scout,
	own: TrooperMind,
	w: ScoutWorld,
	dtMs: number,
	{ shakes = [], others = [], crowded = () => false, fallen, shelter }: TrooperSenses
): TrooperStep {
	const t = TROOPER;
	const { position: here } = was;
	const soft = trooperSoft(w, fallen);
	const { alert, fled } = felt(was, own.fled, shakes, dtMs);
	const lead = alert.at;
	let { mind } = was;
	const said = (scout: Scout, more: Partial<TrooperStep> = {}): TrooperStep => ({
		// Its way under here drips nothing on the ground over it.
		...bleeding({ ...was, walked: scout.walked }, scout, w, dtMs),
		...more
	});

	if (own.phase === 'swell') {
		// Its quarry has come right up to it: that will not do, and it tries elsewhere.
		if (crowded(here) || !soft.at(here, t.room))
			return said({
				...was,
				alert,
				mind: { ...mind, thinkMs: t.thinkMs * 4 },
				trooper: { ...own, phase: 'under', ms: 0, spot: null, last: here, fled }
			});
		const out = own.ms >= t.swellMs;
		const risen: { -readonly [K in keyof TrooperMind]: TrooperMind[K] } = { ...own, fled };
		if (out) delete risen.ordered;
		return said(
			{
				...was,
				alert,
				trooper: out ? { ...risen, phase: 'climb', ms: 0, last: here } : risen
			},
			out ? { breaks: here } : {}
		);
	}

	const takenSpots = () => {
		const theirs = others.flatMap((s) => (s.trooper?.spot ? [s.trooper.spot.at] : []));
		const up = others.flatMap((s) =>
			s.trooper && s.trooper.phase !== 'under' ? [s.position] : []
		);
		return [...theirs, ...up, ...(own.last ? [own.last] : [])];
	};

	// Keep underground trips brief (#3732): once its brief underground timer expires, emerge on soft ground.
	const underCap = lead ? t.burrow.underMaxMs : t.burrow.underRoamMs;
	// Told to rise (#4338), its time is up now, whoever has called it, and it needs no ridge first.
	const { ordered = false } = own;
	const rested = ordered || own.restMs <= 0;
	const timeUp = ordered || (own.ms >= underCap && rested);
	const called = !!was.told?.look && !ordered;
	const ridgeM = ordered ? 0 : t.ridge;
	if (timeUp && !called && own.run >= ridgeM && soft.at(here, t.room) && !crowded(here)) {
		return said(
			{
				...was,
				alert,
				speed: 0,
				mind: { ...mind, way: [] },
				trooper: { ...own, phase: 'swell', ms: 0, fled, spot: null }
			},
			{ swells: here }
		);
	}

	// Where it means to come up: ambush spot near lead, or nearest soft emergence once the brief trip cap hits.
	let { spot } = own;
	if (timeUp) {
		const broken =
			!!spot &&
			(crowded(spot.at) ||
				!soft.at(spot.at, t.room) ||
				(mind.thinkMs <= 0 && !soft.along(spot.from, spot.at, 0.6)));
		if (broken) spot = null;
		if ((!spot || apart(here, spot.at) > 45) && mind.thinkMs <= 0) {
			const aim = lead ?? w.places.rounds[mind.next] ?? here;
			const near = ordered ? nearby(soft, here, takenSpots(), crowded) : null;
			const picked = near ?? emerge(w, soft, here, aim, takenSpots(), crowded);
			if (picked && (!spot || apart(here, picked.at) + 5 < apart(here, spot.at))) {
				spot = picked;
				mind = { ...mind, way: [], thinkMs: t.thinkMs * 4 };
			} else {
				mind = { ...mind, thinkMs: t.thinkMs * 4 };
			}
		}
	} else if (!lead) spot = null;
	else if ((!spot || misses(spot, lead, fled)) && mind.thinkMs <= 0) {
		spot = ambush(w, soft, { here, lead, fled, taken: takenSpots(), shelter });
		mind = spot
			? { ...mind, way: [], thinkMs: 0 }
			: { ...mind, way: soft.ground.way(here, lead), thinkMs: t.thinkMs * 4 };
	}

	// Whether it was already committed to the straight ridge run-in to `spot.at` on the last step.
	const runningIn = !!spot && mind.way.length === 1 && apart(mind.way[0]!, spot.at) < 0.05;
	// Re-check `soft.along` on the think cadence or at the ridge start rather than every 16 ms tick
	// over long open stretches, while `ridge = soft.at(at, 0.6)` still checks every single step.
	const checkIn = !!spot && (mind.thinkMs <= 0 || apart(here, spot.from) < 0.5);
	let clearIn = runningIn;
	if (spot && checkIn) {
		const enough = own.run + apart(here, spot.at) > t.ridge + 0.5;
		clearIn = runningIn || enough ? soft.along(here, spot.at, 0.6) : false;
	}

	// The way there: to where its ridge starts, and on along that.
	let goal: Spot | null;
	// Called (./invidOrders), it stops and waits for the word.
	if (called) goal = null;
	// Told to rise, straight there, deep under whatever stands between.
	else if (ordered && spot) goal = spot.at;
	else if (spot)
		goal = own.run + apart(here, spot.at) > t.ridge + 0.5 && clearIn ? spot.at : spot.from;
	// Nowhere to come up at them: near them all the same, till it surfaces or forgets them.
	else if (lead) goal = apart(lead, here) > t.spot.far ? lead : null;
	else {
		const indices = softRoundsOf(w, soft);
		let place = w.places.rounds[mind.next];
		const arrived = !!place && apart(place, here) < 1;
		const lies = arrived || !indices.includes(mind.next);
		const dwellMs = lies ? mind.dwellMs + dtMs : 0;
		mind = { ...mind, dwellMs };
		if (lies && (!arrived || dwellMs >= t.dwellMs.rounds)) {
			const been = mind.been.map((ms, k) => (k === mind.next ? mind.ms : ms));
			const next = nextRound(w, indices, t.speed.rounds, was, others);
			if (next !== null) {
				mind = { ...mind, been, next, dwellMs: 0, thinkMs: 0 };
				place = w.places.rounds[next];
			}
		}
		goal = place && apart(place, here) >= 1 ? place : null;
	}
	if (!goal) mind = { ...mind, way: [] };
	else if (spot && goal === spot.at)
		mind = { ...mind, way: [goal], ...(mind.thinkMs <= 0 ? { thinkMs: t.thinkMs } : {}) };
	else if (mind.thinkMs <= 0 || runningIn)
		mind = { ...mind, way: soft.ground.way(here, goal), thinkMs: t.thinkMs };

	// Its body, along that.
	const dt = dtMs / 1000;
	let { way } = mind;
	const left = way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : here), 0);
	const top = lead || ordered ? t.speed.hunt : t.speed.rounds;
	const wish = Math.min(top, Math.sqrt(2 * t.accel * left));
	const speed = eased(was.speed, wish, t.accel * dt * (wish < was.speed ? 2 : 1));
	let go = Math.min(speed * dt, left);
	let at: Spot = here;
	while (way.length && go > 0) {
		const d = apart(at, way[0]!);
		if (d > go) {
			at = round(at, toward(at, way[0]!), go);
			break;
		}
		[at] = way as [Spot];
		way = way.slice(1);
		go -= d;
	}
	mind = { ...mind, way };
	const gone = apart(at, here);
	const position = { x: at.x, y: soft.ground.height(at.x, at.z), z: at.z };
	const ridge = soft.at(at, 0.6);
	const run = ridge ? own.run + gone : 0;
	const walked = was.walked + gone;
	const there = !!spot && apart(at, spot.at) < 0.05;
	const swells =
		(there || (timeUp && !called)) &&
		rested &&
		run >= ridgeM &&
		!crowded(at) &&
		soft.at(at, t.room);
	// Its ridge broke or met hard ground too near the spot to push up another, over a sliver of
	// hard ground `along` stepped across (or something that fell): going back to start it again
	// would break it there again, for ever (#3776).
	const broke =
		!!spot &&
		!ordered &&
		(((goal === spot.at || runningIn) && !ridge && apart(at, spot.at) < t.ridge + 1) ||
			(runningIn && !clearIn && apart(here, spot.at) < t.ridge + 1) ||
			(goal === spot.from && apart(at, spot.from) < 0.05 && !soft.along(at, spot.at, 0.6)));
	// There, and it will not do, or no way to it: it goes and tries another.
	const elsewhere = broke || (there && !swells && rested);
	const stretch = 4;
	const ridged = ridge && Math.floor(walked / stretch) > Math.floor(was.walked / stretch);
	return said(
		{
			...was,
			position,
			heading: gone > 1e-6 ? toward(here, at) : was.heading,
			speed,
			walked,
			alert,
			mind: elsewhere ? { ...mind, way: [], thinkMs: t.thinkMs * 4 } : mind,
			trooper: {
				...own,
				ridge,
				run,
				fled,
				spot: elsewhere ? null : spot,
				...(elsewhere && spot ? { last: { x: spot.at.x, z: spot.at.z } } : {}),
				...(swells ? { phase: 'swell' as const, ms: 0 } : {})
			}
		},
		{ ...(swells ? { swells: position } : {}), ...(ridged ? { ridged: position } : {}) }
	);
}

/** Out of the ground: climbing out, walking/flying/fighting above ground, or digging back in. */
function above(
	was: Scout,
	own: TrooperMind,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	senses: TrooperSenses
): TrooperStep {
	const t = TROOPER;
	const dt = dtMs / 1000;
	const { position: here } = was;
	const { under: deep } = t.sunk;
	const digRate = (deep * dtMs) / t.climbMs;
	const { pulses = [], others = [], rumbles = [], fallen, shelter } = senses;

	// Hysteresis proximity tracking for far-only burrowing (#3732).
	const prox = senses.quarryAt ?? quarry?.position ?? null;
	const qDist = prox ? apart(here, prox) : null;
	let { farLatch, farMs } = own;
	if (qDist === null) {
		farLatch = false;
		farMs = 0;
	} else if (qDist >= t.burrow.far) {
		farLatch = true;
		farMs += dtMs;
	} else if (qDist <= t.burrow.near) {
		farLatch = false;
		farMs = 0;
	} else {
		// Inside the hysteresis band (near..far): keep farLatch, reset sustained-far hold timer.
		farMs = 0;
	}

	// Climbing out onto its feet, or digging back down into soft ground.
	if (own.phase === 'climb' || own.phase === 'dig') {
		const eye = { x: here.x, y: here.y + t.eye - own.sunk, z: here.z };
		const looked =
			own.phase === 'dig' || own.sunk >= t.eye
				? { alert: was.alert, raised: null }
				: stepAlert(
						was.alert,
						w.sight,
						eye,
						upright(was.heading),
						quarry ?? NOBODY,
						dtMs,
						EYES,
						null
					);
		const alert = placed(looked.alert, quarry, trooperSky(w, fallen));
		let phase: TrooperPhase = own.phase;
		let { ms, sunk, restMs } = own;
		let more: Partial<TrooperStep> = {};
		const facing = alert.at && apart(alert.at, here) > 0.3 ? toward(here, alert.at) : was.heading;
		const off = wrap(facing - was.heading);
		const most = phase === 'dig' ? 0 : t.turnFire * dt;
		const heading = wrap(was.heading + clamp(off, -most, most));

		if (phase === 'climb') {
			sunk = Math.max(0, sunk - digRate);
			if (sunk <= 0) {
				phase = 'up';
				ms = 0;
				restMs = t.burrow.upMs;
				farMs = 0;
				farLatch = false;
			}
		} else {
			// The first of it, just down out of the sky, is a puff too.
			if (own.ms <= dtMs && own.sunk === 0) more = { digs: here };
			// If the player charged well inside the near hysteresis bound early in a dig, stay up instead.
			if (qDist !== null && qDist <= t.burrow.near && own.ms > dtMs && sunk < 1.5) {
				phase = 'climb';
				ms = 0;
			} else {
				sunk = Math.min(deep, sunk + digRate);
				if (sunk >= deep) {
					phase = 'under';
					ms = 0;
					restMs = t.burrow.digRestMs;
				}
			}
		}
		const buriedNow = phase === 'under';
		return {
			...bleeding(
				was,
				{
					...unroofed(was),
					heading,
					speed: 0,
					alert,
					mind: { ...was.mind, way: [], thinkMs: 0 },
					trooper: {
						...own,
						phase,
						ms,
						sunk,
						restMs,
						farMs,
						farLatch,
						gun: discGun(),
						ridge: false,
						...(buriedNow ? { run: 0, spot: null, fled: null } : {})
					}
				},
				w,
				dtMs
			),
			...(looked.raised ? { raised: looked.raised } : {}),
			...more
		};
	}

	// Above ground (`phase === 'up'`, standing on its feet): Scout-like walking, long-range flight, disc fire.
	const sky = trooperSky(w, fallen);
	const on = was.roof !== undefined && sky.roof(was.roof) ? was.roof : undefined;
	const ground = on === undefined ? sky.ground : sky.roof(on)!;
	const eye = { x: here.x, y: here.y + t.eye, z: here.z };

	// Senses above ground: eyes + protoculture pulses (respecting `told.leave`).
	const looked = stepAlert(
		was.alert,
		w.sight,
		eye,
		upright(was.heading),
		quarry ?? NOBODY,
		dtMs,
		EYES,
		null
	);
	let alert = placed(looked.alert, quarry, sky);
	const sees = alert.state === 'spotted' && alert.sees && !!quarry;
	const left = (p: Vec3) => !!was.told?.leave.some((l) => apart(l, p) < LEFT_ALONE);
	const pulse = feltFrom(
		eye,
		pulses.filter((p) => !p.rooted && !(p.loose && left(p.at)))
	);
	if (pulse && !sees) alert = { ...alert, state: 'heard', at: pulse.at, ms: 0, unseenMs: 0 };

	let fled = own.fled;
	if (sees && was.alert.sees && was.alert.state === 'spotted' && was.alert.at && alert.at) {
		const dx = alert.at.x - was.alert.at.x;
		const dz = alert.at.z - was.alert.at.z;
		const g = Math.hypot(dx, dz);
		fled = g / dt > 1 ? { x: dx / g, z: dz / g } : null;
	}

	let mind: ScoutMind = was.mind;
	// Shot, or feeling an engine, somewhere else as it searches, it goes there: a new lead starts
	// the looking over, as a Scout's does (#3964).
	const newLead =
		mind.place !== null && !!own.searches && !!alert.at && apart(alert.at, own.searches) > 1;
	if (alert.state !== was.alert.state || newLead)
		mind = { ...mind, place: null, looked: [], dwellMs: 0, thinkMs: 0 };

	const clearOfTaken: Taken[] =
		!was.flight && was.flyMs !== undefined ? [] : others.flatMap((o) => landsBy(sky, was, o, 0.4));
	if (sees && alert.at) clearOfTaken.push({ ...alert.at, by: t.fire.stand });

	// Currently flying through the air (#3732).
	if (was.flight?.phase === 'air') {
		const face = apart(was.flight.to, here) > 1 ? toward(here, was.flight.to) : was.heading;
		const turn = t.turn * dt;
		const heading = wrap(was.heading + clamp(wrap(face - was.heading), -turn, turn));
		const flier = { ...was, heading, flight: was.flight };
		const { down, hit, ...air } = flyOn(sky, flier, clearOfTaken, dtMs, false, TROOPER_FLY);
		const flight = { ...air.flight, legs: 0 };
		const { roof } = flight.to;
		const up: Scout = {
			...unroofed(was),
			...air,
			flight,
			alert,
			mind: { ...mind, way: [], thinkMs: 0 },
			trooper: { ...own, sunk: 0, farMs, farLatch, fled, gun: discGun(), ridge: false }
		};
		const next: Scout = down
			? { ...up, speed: 0, flyMs: t.fly.restMs, ...(roof === undefined ? {} : { roof }) }
			: up;
		return {
			...bleeding(was, next, w, dtMs, { ...air.position, y: under(sky, air.position) }),
			...(down ? { step: air.position, landed: { at: air.position, speed: hit } } : {}),
			...(looked.raised ? { raised: looked.raised } : {})
		};
	}

	// Thrust ball swelling before liftoff, or going out after landing.
	if (was.flight) {
		const f = was.flight;
		const fms = f.ms + dtMs;
		const rests = was.flyMs === undefined ? 0 : was.flyMs - dtMs;
		const rest = rests > 0 ? { flyMs: rests } : {};
		let flightState: Pick<Scout, 'flight' | 'flyMs'>;
		if (f.phase === 'out') {
			flightState = fms < t.fly.outMs ? { ...rest, flight: { ...f, ms: fms, legs: 0 } } : rest;
		} else if (fms < t.fly.swellMs) {
			flightState = { flight: { ...f, ms: fms, legs: 0 } };
		} else {
			const goes =
				(f.to.roof === undefined || !!sky.roof(f.to.roof)) &&
				flightMs(sky, here, f.to, TROOPER_FLY) <= t.fly.longestMs;
			flightState = { flight: { ...f, phase: goes ? 'air' : 'out', ms: 0, legs: 0 } };
		}
		const face = apart(f.to, here) > 1 ? toward(here, f.to) : was.heading;
		const heading = wrap(was.heading + clamp(wrap(face - was.heading), -t.turn * dt, t.turn * dt));
		const next: Scout = {
			...unroofed(was),
			heading,
			speed: 0,
			alert,
			mind: { ...mind, way: [], thinkMs: 0 },
			...flightState,
			...(on === undefined ? {} : { roof: on }),
			trooper: { ...own, sunk: 0, farMs, farLatch, fled, gun: discGun(), ridge: false }
		};
		return {
			...bleeding(was, next, w, dtMs),
			...(looked.raised ? { raised: looked.raised } : {})
		};
	}

	// On its feet above ground.
	const falls = shakenBy(rumbles, here, false);
	const flees = falls ? clearOfFall(falls, here, sky.ground.free) : null;
	const { look: halts, via } = was.told ?? {};
	const detour = alert.state === 'unaware' ? undefined : via;

	// Somebody on foot close by, and its claw to take them with (#4073, ./trooperGrab).
	const { grasp } = senses;
	const holding = own.grab?.phase === 'hold' || own.grab?.phase === 'throw';
	const grabbed = stepGrab(
		was,
		grasp,
		{
			ready:
				on === undefined &&
				sees &&
				!flees &&
				!halts &&
				!own.grabRestMs &&
				own.gun.heldMs === null &&
				!holdsFire(shelter, [here], [alert.at]),
			clear: (from, to) => clearLine(w.sight, from, to)
		},
		dtMs
	);
	own = grabbed.grab ? { ...own, grab: grabbed.grab } : letGo(own, grabbed.restMs ?? 0);
	const closes = own.grab?.phase === 'close';
	if (own.grab && !closes) {
		// Its feet planted, it turns to them till it has them, and with them no more.
		const to = grasp && !holding && apart(grasp.at, here) > 0.3 ? toward(here, grasp.at) : null;
		const off = to === null ? 0 : clamp(wrap(to - was.heading), -t.turnFire * dt, t.turnFire * dt);
		return {
			...bleeding(
				was,
				{
					...unroofed(was),
					heading: wrap(was.heading + off),
					speed: 0,
					alert,
					mind: { ...mind, way: [], thinkMs: 0 },
					...(was.flyMs === undefined ? {} : { flyMs: Math.max(1, was.flyMs - dtMs) }),
					trooper: { ...own, sunk: 0, farMs, farLatch, fled, gun: discGun(), ridge: false }
				},
				w,
				dtMs
			),
			...(looked.raised ? { raised: looked.raised } : {})
		};
	}
	/** How near its quarry it comes (m): walking in to take them, within its reach. */
	const stand = closes ? GRAB.stand : t.fire.stand;

	// Combat: disc gun bursts, cancelling on hurt-during-windup or flower shelter or fleeing.
	let { gun, target, bursts, fireRestMs, searches } = own;
	let more: Partial<TrooperStep> = {};
	if (sees && quarry) target = { ...quarry.position, y: quarry.position.y + t.at };
	const firing = gun.heldMs !== null;
	const hurt = own.health < was.trooper!.health;
	const barrels = barrelsAt({ ...was, trooper: { ...own, sunk: 0 } });
	const barred = holdsFire(shelter, [here, ...barrels], [alert.at, firing ? target : null]);
	const qOff = sees && quarry ? apart(here, quarry.position) : Infinity;

	// Aiming direction to check if lined up for fire.
	const aimTarget = sees && quarry ? quarry.position : alert.at;
	const aimOff =
		aimTarget && apart(aimTarget, here) > 0.3 ? wrap(toward(here, aimTarget) - was.heading) : 0;

	if (flees || halts) {
		gun = discGun();
	} else if (firing && !gun.gone && hurt) {
		gun = discGun();
		fireRestMs = t.fire.hurtRestMs;
	} else {
		const pull =
			!firing &&
			!closes &&
			!barred &&
			fireRestMs <= 0 &&
			sees &&
			qOff <= t.fire.far &&
			Math.abs(aimOff) < 0.25;
		const shot = stepDiscGun(gun, { pull, up: !barred }, dtMs);
		gun = shot.gun;
		if (pull) bursts++;
		if (shot.pairs && target) {
			more = {
				fires: {
					shot: `${was.id}.${bursts}.${own.ms}`,
					barrels,
					at: target
				}
			};
		}
		if (firing && gun.heldMs === null) fireRestMs = t.fire.restMs;
	}
	const isFiring = gun.heldMs !== null;

	// Skirting round a Flower of Life for a clear shot (#3586): check barrels aimed at the quarry so turning does not re-bar them.
	const aimedBarrels =
		alert.at && apart(alert.at, here) > 0.3
			? barrelsAt({ ...was, heading: toward(here, alert.at), trooper: { ...own, sunk: 0 } })
			: barrels;
	const barredAimed =
		barred || holdsFire(shelter, [here, ...aimedBarrels], [alert.at, firing ? target : null]);
	const skirts =
		barredAimed && shelter && alert.at && apart(here, alert.at) <= t.fire.far
			? (clearOf(ground, here, alert.at, shelter) ??
				(alert.state === 'spotted' ? roundOn(ground, here, alert.at) : null))
			: null;

	// Goal selection (Scout-like patrol, search, pursuit).
	const roundIndices = walkRoundsOf(w);
	let goalAt: Spot | Vec3;
	let goalLook: Spot | null = null;
	let standOff = 0;

	if (flees) {
		goalAt = flees;
	} else if (halts) {
		goalAt = here;
		goalLook = halts;
	} else if (isFiring) {
		goalAt = here;
		goalLook = aimTarget;
	} else if (detour) {
		goalAt = detour;
	} else if (skirts) {
		goalAt = skirts;
		goalLook = alert.at;
	} else if (alert.state === 'spotted' && alert.at) {
		const d = apart(here, alert.at);
		const stopAt = was.speed > 0.2 ? t.fire.ideal - 4 : t.fire.ideal;
		const holds = sees && (d <= stand || (!closes && d <= stopAt && fireRestMs <= 0 && !barred));
		goalAt = holds ? here : alert.at;
		goalLook = alert.at;
		standOff = t.fly.standOff;
	} else if (alert.state === 'heard' && alert.at) {
		const place: Place | null = mind.place === null ? null : (w.places.hiding[mind.place] ?? null);
		const { at: lead } = alert;
		const nextPlace = () => nextHiding(w, lead, here, mind, fled);
		// It can see from here that nobody is there: it looks about, then goes round the places
		// near it to hide. With none of those it walks up to it, rather than stand here till it forgets.
		const looksHere =
			!place &&
			!barred &&
			apart(here, lead) <= t.fire.ideal &&
			clearLine(w.sight, eye, { ...lead, y: lead.y + t.at }) &&
			nextPlace() !== null;
		goalAt = looksHere ? here : (place ?? alert.at);
		goalLook = place?.look ?? alert.at;
		standOff = place ? 0 : t.fly.standOff;
		const arrived =
			looksHere || (roofOf(sky, goalAt) === on && apart(ground.free(goalAt), here) < t.there);
		mind = { ...mind, dwellMs: arrived ? mind.dwellMs + dtMs : 0 };
		if (arrived && mind.dwellMs >= t.dwellMs.search) {
			const next = nextPlace();
			if (next !== null) {
				mind = {
					...mind,
					place: next,
					looked: [...mind.looked, next],
					dwellMs: 0,
					thinkMs: 0
				};
				searches = { x: lead.x, z: lead.z };
				const p = w.places.hiding[next]!;
				goalAt = p;
				goalLook = p.look;
			} else {
				// It has looked everywhere there is, as a Scout has then: back to its rounds.
				alert = createAlert();
				mind = { ...mind, place: null, looked: [], dwellMs: 0, thinkMs: 0 };
			}
		}
	} else {
		// Unaware patrol on foot like a Scout (#3732).
		let place = w.places.rounds[mind.next];
		const valid = !!place && place.plant === undefined;
		const arrived = valid && on === undefined && apart(ground.free(place!), here) < t.there;
		const dwellMs = arrived ? mind.dwellMs + dtMs : 0;
		mind = { ...mind, dwellMs };
		if (!valid || (arrived && dwellMs >= t.dwellMs.rounds)) {
			const been = mind.been.map((m, k) => (k === mind.next ? mind.ms : m));
			const next = nextRound(w, roundIndices, t.walk.rounds, was, others);
			if (next !== null) {
				mind = { ...mind, been, next, dwellMs: 0, thinkMs: 0 };
				place = w.places.rounds[next];
			}
		}
		goalAt = place ?? here;
		goalLook = place?.look ?? null;
	}

	// Pathing & flight decision (for longer trips, #3732).
	const restedFly = was.flyMs === undefined;
	const nextFlyMs = was.flyMs === undefined ? 0 : Math.max(0, was.flyMs - dtMs);
	let liftTo: Landing | null = null;
	const wantsMove = goalAt !== here && apart(here, goalAt) > t.there * 0.5;
	if (!wantsMove || isFiring || halts) {
		mind = { ...mind, way: [], thinkMs: 0 };
	} else if (mind.thinkMs <= 0) {
		const goalRoof = roofOf(sky, goalAt);
		const to: Landing =
			goalRoof === undefined ? goalAt : { ...sky.roof(goalRoof)!.free(goalAt), roof: goalRoof };
		let way = ground.way(here, to);
		const flight =
			restedFly && !flees && !skirts
				? trooperFlightTo(sky, { here, on, goal: goalAt, way, standOff, taken: clearOfTaken })
				: null;
		if (flight) {
			way = [];
			if (was.speed < 1.5) liftTo = flight;
		}
		mind = { ...mind, way, thinkMs: t.thinkMs };
	}

	// Only allow burrowing again when the player is far away, sustained, rested, on soft ground, and not taking flight (#3732).
	const leadFar = !alert.at || apart(here, alert.at) >= t.burrow.far;
	if (
		!liftTo &&
		!flees &&
		!halts &&
		!sees &&
		!isFiring &&
		own.restMs <= 0 &&
		farLatch &&
		farMs >= t.burrow.holdMs &&
		leadFar &&
		on === undefined &&
		trooperSoft(w, fallen).at(here, t.room)
	) {
		return {
			...bleeding(
				was,
				{
					...unroofed(was),
					speed: 0,
					alert,
					mind: { ...mind, way: [], thinkMs: 0 },
					trooper: {
						...own,
						phase: 'dig',
						ms: 0,
						sunk: 0,
						farMs: 0,
						farLatch,
						fled,
						gun: discGun(),
						target,
						bursts,
						fireRestMs,
						...(searches ? { searches } : {}),
						ridge: false
					}
				},
				w,
				dtMs
			),
			...(looked.raised ? { raised: looked.raised } : {})
		};
	}

	// Walk along `way`.
	let { way } = mind;
	while (way.length > 1 && apart(way[0]!, here) < 0.7) way = way.slice(1);
	if (way !== mind.way) mind = { ...mind, way };
	const to = way[0] ?? here;
	const leftDist = wayLength(here, way);
	const nearQuarry = sees && alert.at && !skirts && !flees ? apart(here, alert.at) : Infinity;
	const going =
		!liftTo && !isFiring && !halts && nearQuarry > stand && leftDist > (sees ? 0.2 : t.there * 0.5);

	const facing = liftTo
		? apart(liftTo, here) > 1
			? toward(here, liftTo)
			: was.heading
		: isFiring && aimTarget && apart(aimTarget, here) > 0.3
			? toward(here, aimTarget)
			: going && (nearQuarry > t.fire.ideal || way.length > 1 || !!skirts)
				? toward(here, to)
				: goalLook && apart(goalLook, here) > 0.3
					? toward(here, goalLook) + (sees || isFiring ? 0 : sweeping(mind.dwellMs))
					: was.heading + (sweeping(mind.dwellMs) - sweeping(Math.max(0, mind.dwellMs - dtMs)));
	const off = wrap(facing - was.heading);
	const turnRate = isFiring ? t.turnFire : t.turn;
	const heading = wrap(was.heading + clamp(off, -turnRate * dt, turnRate * dt));

	const hurries = !!w.bare?.(here) && alert.state === 'unaware';
	const pace =
		alert.state === 'spotted' || flees
			? t.walk.chase
			: alert.state === 'heard'
				? t.walk.search
				: hurries
					? t.walk.sand
					: t.walk.rounds;
	const goes = w.bleeds && isSmoking(was.health) ? pace * BLEED.limp : pace;
	const room = nearQuarry < Infinity ? Math.max(0, nearQuarry - stand) : leftDist;
	const wish = going
		? Math.min(goes, Math.sqrt(2 * t.brake * room)) *
			Math.max(t.about, Math.cos(wrap(toward(here, to) - heading)))
		: 0;
	const speed = eased(was.speed, wish, (wish > was.speed ? t.accel : t.brake) * dt);
	const gone = Math.min(speed * dt, going ? leftDist : 0);
	const aheadSpot = { x: here.x + Math.sin(heading) * gone, z: here.z + Math.cos(heading) * gone };
	const spot = gone > 1e-6 ? stepOn(ground, here, aheadSpot, Math.max(speed, goes) * dt) : here;
	const y = eased(here.y, ground.height(spot.x, spot.z), t.climb * dt);
	const position = { x: spot.x, y, z: spot.z };
	const walked = was.walked + apart(position, here);
	const stepped = Math.floor(walked / t.stride) > Math.floor(was.walked / t.stride);

	const next: Scout = {
		...unroofed(was),
		position,
		heading,
		speed,
		walked,
		alert,
		mind,
		...(liftTo
			? { flight: { phase: 'swell' as const, ms: 0, to: liftTo, vy: 0, legs: 0 } }
			: nextFlyMs > 0
				? { flyMs: nextFlyMs }
				: {}),
		...(on === undefined ? {} : { roof: on }),
		trooper: {
			...own,
			phase: 'up',
			sunk: 0,
			farMs,
			farLatch,
			fled,
			gun,
			target,
			bursts,
			fireRestMs,
			...(searches ? { searches } : {}),
			ridge: false
		}
	};
	return {
		...bleeding(was, next, w, dtMs),
		...(stepped ? { step: position } : {}),
		...(looked.raised ? { raised: looked.raised } : {}),
		...more
	};
}
