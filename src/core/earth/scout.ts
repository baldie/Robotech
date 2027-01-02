/**
 * The Invid Scout (#2895; the design is #2734): one small, clawed thing
 * that walks the Earth town. It has to reach you to hurt you, and all it knows
 * of you is what its own eyes have told it.
 *
 * By Decision 0021 it is given senses and things it cares about, and no tricks:
 *
 * - **What it senses.** Its eyes (guide/alert `stepAlert`, the city's own, with
 *   guide/skill `INVID_SCOUT`), a look a step. Protoculture at work (#2898,
 *   ./feel): a running engine, a cracked cell, a shot. A blow tells it where it came from.
 * - **What it knows.** Where it last saw or felt its quarry and which way that was
 *   heading, which places it has looked in since, and how long ago it was last
 *   at each place on its rounds. Never where a quarry it cannot see is.
 * - **What it cares about,** the first of these there is: a quarry close by; a cell
 *   cracked open (#2900); a quarry further off; where it
 *   lost it, then the places near there it has not looked in yet
 *   (guide/search); the place on its rounds it has left the longest, a Flower of
 *   Life (#3228) mattering more than any other. It bends over one with its eyes on
 *   the plant, and leaves it be while another is seeing to it.
 * - **How it looks into a house** (#3237, Experimental): by the cone of its searching
 *   eye (./peek), and by nothing else while that is out.
 *   A house coming down on it matters more than all of these but a quarry it has its
 *   eyes on (#3418, ./houseHarm).
 * - **What it can do.** Walk anywhere on the ground, round what stands there
 *   (./openGround), swipe with a claw at what is in reach, and fly, slowly and
 *   not for long, where that gets it there sooner (#3301, ./scoutFly). At somebody it
 *   sees and has no way to reach it fires small discs (#3895, ./scoutDiscs). After a
 *   jet in the air it flies as fast as in the show (#4364, ./airHunt).
 *
 * Hurt, it bleeds (#3236, standard since #3598, ./bleed), and badly hurt it limps, slower.
 *
 * So looking in at a window, coming round behind a house, or giving up and
 * going back to its rounds are nowhere written as such.
 *
 * What a Soldier tells it (#3424, ./invidOrders) is a place, and it goes and looks.
 *
 * Its quarry is handed to `stepScout`, never "the player". Everything it
 * remembers is on its own record, stepped on the fixed tick; nothing here rolls
 * a die but the order of its first round, off the town's own seed. Engine-free.
 *
 * Taste call (taste:pacing): every number in SCOUT is Scout's pick or a guess,
 * not yet seen by David.
 */
import { seeded } from '../breach/random';
import type { CityLayout, Rect } from '../city/layout';
import type { Wing } from './airHunt';
import type { HangarThief } from './hangarRaid';
import type { Attention } from './colony/attention';
import type { Sensed } from './colony/evidence';
import type { Shows } from './colony/shown';
import type { Fall } from './bodyFall';
import type { Chip } from './invidStruck';
import type { Hatch } from './hivePods';
import { isRuinId } from './ruinPlans';
import { box, type Box } from '../collision/proxy';
import { createHealth, isDown, isSmoking, type Health } from '../combat/damage';
import {
	ALERT,
	clearLine,
	createAlert,
	glimpse,
	stepAlert,
	type Alert,
	type AlertTuning
} from '../guide/alert';
import type { RoamWorld } from '../guide/roam';
import { searchGoal, stepSearch, type Search, type Searcher } from '../guide/search';
import { INVID_SCOUT } from '../guide/skill';
import { clamp, type Quat, type Vec3 } from '../math';
import type { World } from '../world/world';
import { BLEED, stepBleed, type Bled, type Bleeding } from './bleed';
import {
	inCone,
	PEEK,
	peekLit,
	peekSweep,
	roomWalls,
	type PeekInsides,
	type PeekLight
} from './peek';
import { clearOfFall, shakenBy, type Rumble } from './houseHarm';
import { closeness, feltFrom, type Pulse } from './feel';
import { FLOWERS, holdsFire, shelterBetween, shelteredIn, type Shelter } from './flowers';
import type { Indoors } from './indoors';
import { soldierGround } from './soldierGround';
import type { Told } from './invidOrders';
import {
	dropOn,
	flightMs,
	flightTo,
	FLY,
	flyOn,
	heightAt,
	placed,
	skyOf,
	type Flight,
	type Landing,
	type Sky,
	type Taken
} from './scoutFly';
import {
	onGround,
	openGroundOf,
	stepOn,
	type OpenGround,
	type Spot,
	type Standing
} from './openGround';
import type { EnforcerMind } from './enforcer';
import { enforcerShapes } from './enforcerBody';
import type { RoyalMind } from './royal';
import { scoutFiring, stepScoutDiscs, type ScoutFires, type ScoutGun } from './scoutDiscs';
import type { SoldierMind } from './soldier';
import type { TrooperMind } from './trooper';

export const SCOUT = {
	/** Its body, metres (Canon.md, official): 2.5 high, 3.75 wide, 3.25 deep. */
	size: { x: 3.75, y: 2.5, z: 3.25 },
	/** Its eye, over the ground (m). */
	eye: 1.7,
	/**
	 * Ground speeds, m/s: on its rounds, looking for what it lost, and after it.
	 * Fodder (#3417, David: "Scout currently moves too fast"), not canon's 64 km/h: a
	 * pilot's jog is 5.2 and a sprint 8.5, so one is got away from and a crowd is not.
	 * Always quicker than it flies (./scoutFly `FLY`).
	 */
	speed: { rounds: 5.5, search: 6, chase: 7 },
	/** ...and on its rounds out on the bare sand, where there is nowhere to look (#2906): the one place it is quicker than that. */
	sand: 13,
	/** Two of them keep their middles this far apart (m), giving way no faster than this (m/s). */
	apart: { least: 3.6, giant: 6.5, give: 5 },
	/** m/s² getting up to speed and pulling up. */
	accel: 16,
	brake: 30,
	/**
	 * An engine it begins to feel (#2898) stops it where it is, turned to it, this
	 * long, ms: time to turn right round, so all of them are seen to turn at once.
	 * Then it comes, from its search pace at the end of the reach up to its chase
	 * at the engine. One off for less than `lullMs` is the same engine still: on
	 * and off again does not hold it there.
	 */
	startle: { ms: 800, lullMs: 5000 },
	/** Radians a second it turns, and how slow it goes when it faces quite the wrong way, as a share. */
	turn: 4.2,
	about: 0.2,
	/** m/s up or down as it climbs over a car or a pile. */
	climb: 7,
	/** It works out where to go this often, ms. */
	thinkMs: 100,
	/** At a spot it was making for inside this, m. */
	there: 1.2,
	/** ...where it looks about this long, ms: on its rounds, and on a search. */
	dwellMs: { rounds: 900, search: 700 },
	/** Looking about, it sweeps this far either side (radians), once every this many ms. */
	sweep: { wide: 0.9, everyMs: 1800 },
	/** One footfall a this many metres. */
	stride: 2.4,
	/**
	 * Its claw: it reaches this far from its middle on plan, and this far up or
	 * down (m). It goes up for `raiseMs`, comes down in `swipeMs` on whoever is
	 * still in front of it (`arc`, radians either side) and no more than `slack`
	 * further off, and takes `restMs` to come back. Once it is up it is committed,
	 * and turns only `turn` as fast: running from it is no use, and a dive to the
	 * side is.
	 *
	 * On a hit (#3739): `damage` is a third of an unarmoured pilot's health so
	 * full health survives two swipes and falls on the third; a surviving swipe
	 * knocks them away (`knock`, m/s) and grants `invincibleMs` across all
	 * attackers.
	 */
	claw: {
		reach: 3.3,
		high: 2.6,
		raiseMs: 450,
		swipeMs: 110,
		restMs: 500,
		slack: 0.5,
		arc: 0.8,
		turn: 0.2,
		damage: 1 / 3,
		invincibleMs: 1500,
		knock: { foot: 12, bike: 10, car: 6 },
		/**
		 * Early lead swipe at a fast oncoming quarry (#4574): above `minSpeed` (m/s,
		 * ~32 km/h), raises its claw at least `warnMs` early, and up to `extraRaiseMs` more at
		 * flat-out speed (less if it only just saw them), lifts to full height in `liftMs`, commits to `aim`, and
		 * yields to any neighbor's active lead claw within `packApart` m or `packGapS` s.
		 * `errMs` is its base timing spread (±ms), tightening with `edge`.
		 *
		 * The warning is the rider's time to react and weave, so it is the same at
		 * every `edge`: a sharper Scout times it better, never shorter. It comes down
		 * along the line they were on, `wide` m either side, so a Cyclone at full lock
		 * 350 ms after the claw goes up is clear of it.
		 */
		lead: {
			minSpeed: 9,
			topSpeed: 200 / 3.6,
			warnMs: 850,
			extraRaiseMs: 260,
			liftMs: 220,
			minSeeMs: 100,
			aheadCos: 0.82,
			clearBody: 2.15,
			frontReach: 3.2,
			wide: 1.1,
			packApart: 8,
			packGapS: 0.45,
			errMs: 120
		}
	},
	/** A quarry in sight nearer than this (m) it is after, whatever it feels; past it, a cracked cell is worth more to it (#2900). */
	sure: 12,
	/** It comes no nearer than this to what it is after, middle to middle (m). */
	stand: 2.35,
	/** Waiting at the edge of a Flower of Life its quarry shelters in (#3733): this far from the plant's middle (m). */
	shelter: 4.5,
	/**
	 * At a Flower of Life of its own (#3228): one is this many times what another
	 * place on its rounds is to it, so it comes by more often. It stands this far
	 * from the middle (m), its claws in among the vines, for `ms`; a torn one it
	 * only looks about, for `bareMs`. Bent over it, its eyes are on the plant: this
	 * far either side (degrees), and nothing behind it however near.
	 */
	tend: { care: 3.5, off: 2.5, ms: 8000, bareMs: 3000, cone: 32 },
	/** It starts at a place on its rounds about this far from where the quarry starts, out of sight of it (m). */
	startOff: 170
} as const;

/** A Soldier's body (#3424, ./soldier), metres: 1.26 wide, 2.28 high, 0.8 deep. */
export const SOLDIER_SIZE = { x: 1.26, y: 2.28, z: 0.8 } as const;
/**
 * How tall a Shock Trooper is to the top of its guns, metres (#4289): the one number to change to
 * make it bigger or smaller. Its body, its reach, its stride, how deep it lies and what it can
 * get through all go by it, drawn and played. Bigger than canon's 4.8 on purpose (Canon.md).
 */
export const TROOPER_TALL = 6.4;
/** ...and how many times as big as its model was made and everything else of it was measured. */
export const TROOPER_SCALE = TROOPER_TALL / 6.4;
/** A Shock Trooper's body (#3425, ./trooper), metres, its guns and its arms, but not the spike its shell ends in. */
export const TROOPER_SIZE = {
	x: 4.3 * TROOPER_SCALE,
	y: TROOPER_TALL,
	z: 3.8 * TROOPER_SCALE
} as const;
/** ...how high its eye is over its feet (m). */
export const TROOPER_EYE = 4.6 * TROOPER_SCALE;
/** ...what it can get through, over and under (./openGround), and how much further from the rest it keeps than a Scout does (m). */
export const TROOPER_GROUND = {
	body: 2.4 * TROOPER_SCALE,
	climb: 2.8 * TROOPER_SCALE,
	head: TROOPER_TALL + 0.2
} as const;
export const TROOPER_ELBOW = 0.45 * TROOPER_SCALE;
/** A Royal Command Battloid's (#3432, ./royal), metres: its body and its arms, not the edges of its shields. */
export const ROYAL_SIZE = { x: 5, y: 8.75, z: 3.4 } as const;
/** Told to leave a cracked cell alone (#3424), it feels none this near the spot (m). */
export const LEFT_ALONE = 8;

/** How it looks for what it lost: guide/search's row for it. */
export const SCOUT_SEARCH: Searcher = { corners: 5, chance: 1, maxMs: 35000, straight: 1 };

/** Which places it looks in, near where it lost its quarry. */
export const HIDING = {
	/** No further from there than this, m. */
	within: 45,
	/** What each place costs: a metre from where it lost it, a metre from itself... */
	fromLost: 1,
	fromHere: 0.5,
	/** ...and lying the way the quarry was heading takes this much off, m. */
	ahead: 22
} as const;

/**
 * A place on its rounds: a second of not having been there is worth this many
 * metres of walking, up to `most` seconds. Before it has been to any, each is as
 * if left up to `first` seconds ago.
 */
const ROUNDS = { metresASecond: 5, most: 1200, first: 240 } as const;

/**
 * Looking for a spot to strike from (#3995): this many places round its quarry, each no
 * more than `lean` (m) nearer what stands there than its way is laid (./openGround `clear`).
 */
const STRIKE = { round: 48, lean: 0.3 } as const;

/** Its eyes: guide/alert's tuning with its senses. */
const EYES: AlertTuning = { ...ALERT, ...INVID_SCOUT, lookMs: 0 };
/** ...bent over a plant of its own (#3228). */
const EYES_DOWN: AlertTuning = { ...EYES, cone: SCOUT.tend.cone, near: 0 };
/** ...peeking in with its searching eye (#3237): only what is in the cone, and quick to know it. */
const EYES_PEEK: AlertTuning = { ...EYES, cone: PEEK.half, near: 0, spotMs: PEEK.spotMs };

/**
 * Endless scaling past the phone cap (#3411, Decision 0021): Scouts notice, chase
 * and strike better first (edges 1..`sharpFull`), purely through sharper senses,
 * speed and claw timing — never given the player's position. From `hullFrom` on,
 * every edge level also adds `hullStep` of base health, with no ceiling, as in the
 * city (core/waves `HULL`). Taste call (taste:pacing): guesses, not yet seen by David.
 */
export const SCOUT_EDGE = {
	/** Edge level at which notice, chase and strike reach their sharpest cap. */
	sharpFull: 6,
	/** Sharpest senses (Decision 0021: pure eyes and search persistence, no omniscience). */
	eyes: {
		spotMs: 220,
		sight: { foot: 110, machine: 180 },
		cone: 75,
		near: 5.5,
		lostMs: 3200,
		heardMs: 60_000
	},
	/** Max extra share of ground speed, acceleration and turn speed at `sharpFull`. */
	speedMost: 0.25,
	turnMost: 0.3,
	/** Sharpest claw raise, rest and lead timing error (ms): quicker and surer strike, still telegraphed and dodgeable. */
	claw: { raiseMs: 280, restMs: 260, leadErrMs: 25 },
	/** First edge level where hulls grow, and the extra share per level with no ceiling. */
	hullFrom: 5,
	hullStep: 0.1
} as const;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Notice tuning for a Scout at endless `edge` (0: base `EYES`). */
export function scoutEdgeEyes(edge = 0): AlertTuning {
	const e = Math.max(0, Math.floor(edge));
	if (e === 0) return EYES;
	const k = Math.min(1, e / SCOUT_EDGE.sharpFull);
	const top = SCOUT_EDGE.eyes;
	return {
		...EYES,
		spotMs: Math.round(mix(INVID_SCOUT.spotMs, top.spotMs, k)),
		sight: {
			foot: Math.round(mix(INVID_SCOUT.sight.foot, top.sight.foot, k)),
			machine: Math.round(mix(INVID_SCOUT.sight.machine, top.sight.machine, k))
		},
		cone: Math.round(mix(INVID_SCOUT.cone, top.cone, k)),
		near: mix(INVID_SCOUT.near, top.near, k),
		lostMs: Math.round(mix(INVID_SCOUT.lostMs, top.lostMs, k)),
		heardMs: Math.round(mix(INVID_SCOUT.heardMs, top.heardMs, k))
	};
}

/** Chase and turn speeds for a Scout at endless `edge` (0: base `SCOUT`). */
export function scoutEdgeSpeed(edge = 0): {
	readonly rounds: number;
	readonly search: number;
	readonly chase: number;
	readonly turn: number;
	readonly accel: number;
} {
	const e = Math.max(0, Math.floor(edge));
	if (e === 0) return { ...SCOUT.speed, turn: SCOUT.turn, accel: SCOUT.accel };
	const k = Math.min(1, e / SCOUT_EDGE.sharpFull);
	const move = 1 + SCOUT_EDGE.speedMost * k;
	return {
		rounds: SCOUT.speed.rounds * move,
		search: SCOUT.speed.search * move,
		chase: SCOUT.speed.chase * move,
		turn: SCOUT.turn * (1 + SCOUT_EDGE.turnMost * k),
		accel: SCOUT.accel * move
	};
}

/** Claw wind-up, recovery and lead timing error for a Scout at endless `edge` (0: base `SCOUT.claw`). */
export function scoutEdgeClaw(edge = 0): {
	readonly raiseMs: number;
	readonly restMs: number;
	readonly leadErrMs: number;
} {
	const e = Math.max(0, Math.floor(edge));
	if (e === 0)
		return {
			raiseMs: SCOUT.claw.raiseMs,
			restMs: SCOUT.claw.restMs,
			leadErrMs: SCOUT.claw.lead.errMs
		};
	const k = Math.min(1, e / SCOUT_EDGE.sharpFull);
	return {
		raiseMs: Math.round(mix(SCOUT.claw.raiseMs, SCOUT_EDGE.claw.raiseMs, k)),
		restMs: Math.round(mix(SCOUT.claw.restMs, SCOUT_EDGE.claw.restMs, k)),
		leadErrMs: Math.round(mix(SCOUT.claw.lead.errMs, SCOUT_EDGE.claw.leadErrMs, k))
	};
}

/** Hull hits to kill at endless `edge` (#3411): base until `hullFrom`, then climbing with no ceiling. */
export function invidHull(baseMax: number, edge = 0): number {
	const past = Math.max(0, Math.floor(edge) - SCOUT_EDGE.hullFrom + 1);
	if (past <= 0) return baseMax;
	const scaled = baseMax * (1 + SCOUT_EDGE.hullStep * past);
	// Sub-1 hulls (Invid Soldier, 0.4) keep two decimal places so early endless waves never round down to 0 (#3414).
	return baseMax >= 1 ? Math.round(scaled) : Math.round(scaled * 100) / 100;
}

/** Applies endless `edge` (#3411) to a newly spawned Invid: records `edge` and scales hull from `hullFrom` on. */
export function withEdge(s: Scout, edge: number): Scout {
	const e = Math.max(0, Math.floor(edge));
	if (e === 0) return s;
	const max = invidHull(s.health.max, e);
	return {
		...s,
		edge: e,
		...(max !== s.health.max
			? {
					health: { max, left: max },
					...(s.trooper ? { trooper: { ...s.trooper, health: max } } : {})
				}
			: {})
	};
}

/** Early intercept committed against a fast oncoming quarry (#4574). */
export interface ClawLead {
	/** Total raise duration for this swing (ms): longer at speed, with skill timing error. */
	readonly raiseMs: number;
	/** The committed strike spot where the quarry was heading when the claw went up. */
	readonly aim: Spot;
	/** Which way they were heading then, a unit long: the line it comes down along. */
	readonly line: Spot;
	/** Set once this downward swipe has landed its one hit. */
	readonly hit?: true;
}

/** Its claw going up, coming down, or on its way back. */
export interface Claw {
	readonly phase: 'raise' | 'swipe' | 'rest';
	/** Ms into the phase. */
	readonly ms: number;
	/** Present on an early lead swing against an oncoming fast quarry (#4574). */
	readonly lead?: ClawLead;
}

/** What it remembers. */
export interface ScoutMind {
	/** How its quarry was moving when it last saw it, m/s on plan; null if it was standing. */
	readonly fled: Spot | null;
	readonly search?: Search;
	/** Places (`ScoutPlaces.hiding`) it has looked in on this search. */
	readonly looked: readonly number[];
	/** The place it is making for on a search; null while that is where it lost its quarry. */
	readonly place: number | null;
	/** When it was last at each place on its rounds (`ScoutPlaces.rounds`), ms of its own time. */
	readonly been: readonly number[];
	/** The one it is making for. */
	readonly next: number;
	/** Ms it has stood looking where it was making for. */
	readonly dwellMs: number;
	/** Its own time, ms. */
	readonly ms: number;
	/** The spots left to walk through, and ms until it works them out again. */
	readonly way: readonly Spot[];
	readonly thinkMs: number;
	/** Where it is going is up on something, or down off it, and it knows no way there (#3301): it makes do with here. */
	readonly stuck?: true;
	/** It sees its quarry, and nowhere it can get to is in a claw's reach of them (#3895). */
	readonly shut?: true;
	/** Its way ends at a spot off to the side that it could strike its quarry from (#3995). */
	readonly aside?: true;
	/** Bent over a Flower of Life (#3228), its eyes on it. */
	readonly tends?: true;
	/** The engine it feels, or last felt (#2898); gone once it has given up looking. */
	readonly felt?: Felt;
	/** The house it is peeking into (#3237), its sight no more than its searching eye's cone. */
	readonly peek?: number;
}

/** What it makes of an engine it has felt. */
export interface Felt {
	/** Where it was the last time it felt it. */
	readonly at: Vec3;
	/** Ms it has been feeling it, and ms since it did: 0 while it does. */
	readonly ms: number;
	readonly quietMs: number;
	/** It was a plant of its own, torn (#3227): it goes all the way there before it gives up on it. */
	readonly rooted?: true;
}

/** Thrown back off its feet (#3585, Boot drop): ground slide (m/s), and ms left before it recovers. Absent: on its feet. */
export interface Knocked {
	readonly vx: number;
	readonly vz: number;
	readonly ms: number;
}

/** How fast a knocked-back Invid's slide dies on the ground (m/s², #3585). */
export const KNOCK_DRAG = 40;

/** `k` one step of `dtMs` on; undefined once recovered. */
export function stepKnocked(k: Knocked, dtMs: number): Knocked | undefined {
	const ms = k.ms - dtMs;
	if (ms <= 0) return undefined;
	const speed = Math.hypot(k.vx, k.vz);
	const next = Math.max(0, speed - (KNOCK_DRAG * dtMs) / 1000);
	const share = speed > 1e-6 ? next / speed : 0;
	return { vx: k.vx * share, vz: k.vz * share, ms };
}

/** `s` with its knockback cleared. */
export function unKnocked(s: Scout): Scout {
	if (!s.knocked) return s;
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.knocked;
	return out;
}

/** One Scout: everything there is to it. */
export interface Scout {
	readonly id: number;
	/** The ground under its middle. */
	readonly position: Vec3;
	readonly heading: number;
	/** Where it was and faced a step back, to draw it between steps. */
	readonly before: { readonly position: Vec3; readonly heading: number };
	/** m/s along its heading. */
	readonly speed: number;
	/** Metres walked, for its feet. */
	readonly walked: number;
	readonly health: Health;
	readonly alert: Alert;
	readonly claw: Claw | null;
	readonly mind: ScoutMind;
	/** Down, and said so (`ScoutStep.down`). */
	readonly fell?: true;
	/** Killed: how far over it is, and whether its body has hit the ground (#4333, ./bodyFall). An Enforcer's is its own. */
	readonly fall?: Fall;
	/** The blows that hurt it in this step (#4333, ./invidStruck): told and gone as the step ends. */
	readonly chips?: readonly Chip[];
	/** What it has bled (#3236); absent where the Invid do not. */
	readonly bleed?: Bleeding;
	/** It is flying (#3301, ./scoutFly), or about to, or just down. */
	readonly flight?: Flight;
	/** The building whose roof it stands on; absent on the ground. */
	readonly roof?: number;
	/** Ms before it can fly again; absent once it can. */
	readonly flyMs?: number;
	/** Its discs (#3895): a burst on its way, or the rest after one. Absent: neither. */
	readonly discs?: ScoutGun;
	/** Killed in the air, it falls: m/s down. */
	readonly drop?: number;
	/** Up after a jet, or coming down from it (#4364, ./airHunt). Absent: it gets about as it ever did. */
	readonly wing?: Wing;
	/** What it is, if not a Scout (#3424): one of theirs with a mind of its own (./soldier). */
	readonly kind?: 'soldier' | 'shockTrooper' | 'enforcer' | 'royalCommand';
	/** A Soldier's own: its arm, its laser. */
	readonly soldier?: SoldierMind;
	/** A Shock Trooper's own (#3425): how deep it is, its ridge, its guns. */
	readonly trooper?: TrooperMind;
	/** An Enforcer's own (#3426): its guns, its beam, its feet. */
	readonly enforcer?: EnforcerMind;
	/** A Royal Command Battloid's own (#3432, ./royal): how it flies, what it means to do. */
	readonly royal?: RoyalMind;
	/** What it has been told, and by whom (#3424, ./invidOrders). */
	readonly told?: Told;
	/** Here for "Meet one now" (#3424): what it is worth is not the score's. */
	readonly guest?: true;
	/** It guards the hive (#4365, ./hiveStep): a guest that keeps to the crater. */
	readonly hive?: true;
	/** It is raiding the Alpha Fighter's hangar (#4369, ./hangarRaid): approaches, breaches, and runs stolen protoculture back to the hive. */
	readonly thief?: HangarThief;
	/** It is on its way out of a pod in the hive's wall (#4502, ./hivePodStep). Absent: it is not. */
	readonly hatch?: Hatch;
	/** Dead, and the hive has counted it (#4502). */
	readonly missed?: true;
	/** Endless edge past the phone cap (#3411): sharper senses/chase/strike first, tougher hull later. Absent or 0: base. */
	readonly edge?: number;
	/** What it sensed of the last step (#4052, ./colony): its own to go by, and no other's. Absent: nothing, or a run without that. */
	readonly senses?: readonly Sensed[];
	/** What it has its mind on, and is used to (#4059, ./colony/attention). Absent: nothing, or a run without that. */
	readonly attention?: Attention;
	/** On a page alone: what of its mind shows, in place of `senses` and `attention` (#4065, ./colony/shown). No step reads it. */
	readonly shows?: Shows;
	/** Thrown back off its feet (#3585, Boot drop): ground slide and recovery timer. Absent: on its feet. */
	readonly knocked?: Knocked;
}

/**
 * What a Scout with nothing else on does about something it noticed (#4059, ./colony/attend):
 * goes and looks from `to`, or stands and looks from where it is. It is no lead on anybody.
 */
export interface Heed {
	readonly look: Spot;
	readonly to?: Spot;
}

/** What a Scout is after: handed to it, whoever it is. */
export interface ScoutQuarry {
	/** Its soles. */
	readonly position: Vec3;
	readonly afoot: boolean;
	/** Held up, dropped or thrown (#4220), and on nothing, whatever they are as high as. */
	readonly aloft?: true;
	/** Up in the air in a jet (#4364): `position` is the jet's middle. Absent: on the ground, or not in one. */
	readonly flying?: true;
	/** On the legs of the Cyclone's armour, or folding into it (#4574): a Scout leads only wheels. */
	readonly armoured?: true;
	/** Which way they face (radians), for one that sees them and would know (#3432). */
	readonly facing?: number;
}

/** Somewhere to stand, and what to look at from there. */
export interface Place extends Spot {
	readonly look: Spot;
	/** It is the middle of a Flower of Life (#3228), this one of the town's: it stands short of it. */
	readonly plant?: number;
	/** It is a side of this building. */
	readonly building?: number;
}

/** What it knows of its own plants (#3228), by their place among the town's. */
export interface Plants {
	/** Torn, and not grown back. */
	readonly bare: readonly number[];
	/** Those another Invid is seeing to: as good as seen to by itself. */
	readonly minded: readonly number[];
}
export const NO_PLANTS: Plants = { bare: [], minded: [] };

export interface ScoutPlaces {
	/** All it walks between when it has nothing to look for. */
	readonly rounds: readonly Place[];
	/** Each side of everything big enough to hide behind or in. */
	readonly hiding: readonly Place[];
}

/** Where a Scout lives, and what it sees by. */
export interface ScoutWorld {
	readonly layout: CityLayout;
	readonly world: World;
	/** The place as the shared eyes read it (guide/roam `roamWorld`). */
	readonly sight: RoamWorld;
	readonly places: ScoutPlaces;
	/** Whether a spot is bare sand (#2906): it hurries over it on its rounds. Absent: nowhere is. */
	readonly bare?: (p: Spot) => boolean;
	/** The houses' insides, for its searching eye (#3237, Experimental). Absent: it looks in as it looks anywhere. */
	readonly peek?: PeekInsides;
	/** The houses' insides, for a Soldier to go in by (#3424, ./indoors). Absent: none does. */
	readonly indoors?: Indoors;
	/** The Invid bleed, and limp (#3236, standard since #3598). Absent with `?invidbleed=off`. */
	readonly bleeds?: true;
	/** A Scout ahead of a fast oncoming quarry raises its claw early (#4574, standard). False with `?leadclaw=off`. */
	readonly leadClaw?: false;
}

/** A Scout's coming down out of the air. */
export interface Landed {
	readonly at: Vec3;
	readonly speed: number;
}

/** One place it could go to next, by its place in its list, and what that is worth to it as shipped: it goes to the most. */
export interface Worth {
	readonly k: number;
	readonly worth: number;
}

/**
 * Who settles what a Scout does next where it has a real choice, in place of the
 * pre-swarm order (#3507, ./swarm: Directed by default since #3734). It is handed what
 * this Scout senses, remembers and may do, and no more. Null, or nobody to ask: as before #3734.
 */
export interface ScoutPicks {
	/** Whether it keeps after the quarry it has in its sight, `at` there, with a cell cracked open felt too. */
	stays(at: Spot, cell: Pulse): boolean;
	/** Which of `ScoutPlaces.hiding` it looks in next, `ms` into its search. */
	place(among: readonly Worth[], ms: number): number | null;
	/** Which of `ScoutPlaces.rounds` it goes to next. */
	round(among: readonly Worth[]): number | null;
}

/** What a Scout did this step. */
export interface ScoutStep {
	readonly scout: Scout;
	/** A foot came down here. */
	readonly step?: Vec3;
	/** It came down out of the air here, on its feet or shot, this fast (m/s) (#3421). */
	readonly landed?: Landed;
	/** Its alert went up: it has its quarry (`spotted`, the !). */
	readonly raised?: 'heard' | 'spotted';
	/** Its claw came down on its quarry. */
	readonly struck?: true;
	/** ...or on nobody, here (#3418): the wall in the way, if there is one. */
	readonly clawed?: Vec3;
	/** A pair of discs is let go, its own (#3895) or another armed Invid's; a Royal Command Battloid's one shot. From here, at that. */
	readonly fires?: Omit<ScoutFires, 'who'> & {
		readonly who?: ScoutFires['who'] | 'royalCommand';
		/** At a jet in the air (#4364, ./invidDiscs `FAST`). */
		readonly fast?: true;
	};
	/** It went down, here. */
	readonly down?: Vec3;
	/** What it bled (#3236). */
	readonly bled?: readonly Bled[];
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** `v` moved to `to`, by no more than `most`. */
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const upright = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

/** Whether it is under the ground (#3425), nothing of it to see, hit or walk into. */
export const buried = (s: Scout): boolean => outOf(s) < 0.3;
/** How much of it is over the ground (m). */
const outOf = (s: Scout): number =>
	s.trooper ? Math.max(0, TROOPER_SIZE.y - s.trooper.sunk) : Infinity;

export const scoutUp = (s: Scout): boolean => !isDown(s.health);

/** Whether it goes at a limp (#3236): badly hurt, where the Invid bleed. */
export const limps = (s: Scout): boolean => !!s.bleed && isSmoking(s.health);

/** How far up its claw is, 0 to 1: up over the raise (briskly up and held high on a lead swing), down in the swipe. */
export function clawLift(claw: Claw | null, edge = 0): number {
	if (!claw || claw.phase === 'rest') return 0;
	if (claw.phase === 'raise') {
		const upMs = claw.lead
			? Math.min(SCOUT.claw.lead.liftMs, claw.lead.raiseMs)
			: scoutEdgeClaw(edge).raiseMs;
		return Math.min(1, claw.ms / upMs);
	}
	return Math.max(0, 1 - claw.ms / SCOUT.claw.swipeMs);
}

/** `s` with the run held (core/run `frozen`): drawn where it is, not between its last two steps. */
export const scoutHeld = (s: Scout): Scout => ({
	...s,
	before: { position: s.position, heading: s.heading }
});

/**
 * In the air (#3301), by how it is drawn there (render/city/scoutMoves): its body
 * from `low` over where its feet would be to its back, and its legs behind it, so
 * wide and thick, from inside its back edge to `to` behind its middle (m).
 */
const FLOWN = { low: 1, legs: { wide: 2.15, thick: 1.05, y: 1.56, to: 3.4 } } as const;

/** A Soldier's body `k` (0 to 1) of the way into a narrow place: its head down, a shoulder first (#3424). */
const slimmed = (k: number) => {
	const { x, y, z } = SOLDIER_SIZE;
	return { x: x - 0.32 * k, y: y - 0.22 * k, z: z + 0.2 * k };
};
/** Whether it is in a house, or in at its door (#3424): there is a wall between it and those outside. */
const indoors = (s: Scout) => !!s.soldier?.search && s.soldier.search.phase !== 'to';

/** The one box round its body, where it is: what the pilot walks into, and a weapon hits. */
export function scoutBody(s: Scout): Box {
	if (s.enforcer) return enforcerShapes(s)[0]!;
	if (s.kind === 'shockTrooper') {
		// What of it is out of the ground (#3425).
		const { x, z } = TROOPER_SIZE;
		const y = outOf(s);
		const c = { x: s.position.x, y: s.position.y + y / 2, z: s.position.z };
		return box(c, { x: x / 2, y: y / 2, z: z / 2 }, upright(s.heading));
	}
	if (s.kind === 'royalCommand') {
		// Leaning into its flight about its own middle (#3432), as it is drawn (render/city/royalLive).
		const { x, y, z } = ROYAL_SIZE;
		const { x: px, y: py, z: pz } = s.position;
		const [a, b] = [(s.royal?.lean ?? 0) / 2, s.heading / 2];
		const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
		const turn = { x: cb * sa, y: sb * ca, z: -sb * sa, w: cb * ca };
		return box({ x: px, y: py + y / 2, z: pz }, { x: x / 2, y: y / 2, z: z / 2 }, turn);
	}
	const { x, y, z } = s.kind ? slimmed(s.soldier?.duck ?? 0) : SCOUT.size;
	const k = s.flight?.legs ?? 0;
	const low = FLOWN.low * k;
	const c = { x: s.position.x, y: s.position.y + (low + y) / 2, z: s.position.z };
	return box(c, { x: x / 2, y: (y - low) / 2, z: z / 2 }, upright(s.heading));
}

/** All a weapon can hit of it: its body, and in the air its legs out behind (#3301). */
export function scoutShapes(s: Scout): Box[] {
	if (buried(s)) return [];
	if (s.enforcer) return enforcerShapes(s);
	const body = scoutBody(s);
	if (s.kind) return [body];
	const k = s.flight?.legs ?? 0;
	const { wide, thick, y, to } = FLOWN.legs;
	const long = to * k - SCOUT.size.z / 2;
	if (long <= 0) return [body];
	const back = SCOUT.size.z / 2 + long / 2;
	const { x, y: up, z } = s.position;
	const c = { x: x - Math.sin(s.heading) * back, y: up + y, z: z - Math.cos(s.heading) * back };
	return [body, box(c, { x: wide / 2, y: thick / 2, z: long / 2 }, upright(s.heading))];
}

/** All a weapon can hit of `scouts`, and whose each is: by its place in `boxes`. */
export function scoutTargets(scouts: readonly Scout[]): { boxes: Box[]; whose: Scout[] } {
	const all = scouts.flatMap((s) => scoutShapes(s).map((b) => [b, s] as const));
	return { boxes: all.map(([b]) => b), whose: all.map(([, s]) => s) };
}

/** The bodies of those of `scouts` still up within `reach` of (x, z). */
export function scoutBodiesNear(
	scouts: readonly Scout[] | undefined,
	x: number,
	z: number,
	reach: number
): Box[] {
	const near = (s: Scout) =>
		scoutUp(s) && apart(s.position, { x, z }) < (s.enforcer ? 6 : SCOUT.size.x) + reach;
	return (scouts ?? []).filter(near).flatMap(scoutShapes);
}

/** The middle of each side of `r`, `off` out from it, looking in: its low x, its high x, its low z, its high z. */
export const sidesOf = (r: Rect, off: number): Place[] => {
	const x = (r.x0 + r.x1) / 2;
	const z = (r.z0 + r.z1) / 2;
	return [
		{ x: r.x0 - off, z, look: { x: r.x0, z } },
		{ x: r.x1 + off, z, look: { x: r.x1, z } },
		{ x, z: r.z0 - off, look: { x, z: r.z0 } },
		{ x, z: r.z1 + off, look: { x, z: r.z1 } }
	];
};

export const PLACES = {
	/** It looks at a wall from this far off it, m. */
	off: 4,
	/** Anything at least this wide either way can be hidden behind, m. */
	wide: 1.5,
	/** Out on the open ground, this far past the last house or street, this many places round the town. */
	out: 70,
	round: 8,
	/** Round a Flower of Life (#3227), this many places this far off it (m). A guess. */
	plant: { round: 7, off: 11 }
} as const;

/** The places in a town a Scout has business at. */
export function scoutPlaces(layout: CityLayout, ground: OpenGround): ScoutPlaces {
	// A place something stands on is no place.
	const stands = (p: Place) => apart(ground.free(p), p) < 1e-6;
	const big = (r: Standing) => Math.min(r.x1 - r.x0, r.z1 - r.z0) >= PLACES.wide;
	const hiding = ground.standing.filter(big).flatMap((r) =>
		sidesOf(r, PLACES.off)
			.filter(stands)
			.map((p) => (r.building === undefined ? p : { ...p, building: r.building }))
	);

	const { streets, buildings } = layout;
	const main = streets.filter((s) => s.axis === 'x');
	const side = streets.filter((s) => s.axis === 'z');
	const ahead = (x: number, z: number, dx: number, dz: number): Place => ({
		x,
		z,
		look: { x: x + dx, z: z + dz }
	});
	const yardSpot = (b: (typeof buildings)[number]) => {
		const off = (p: Place) =>
			Math.min(
				...streets.map((s) => {
					const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
					return Math.hypot(Math.max(s.from - along, 0, along - s.to), across - s.at);
				})
			);
		const sides = sidesOf(b.lot, PLACES.off).filter(stands);
		return sides.sort((a, c) => off(c) - off(a)).slice(0, 1);
	};
	const houses = buildings.filter((b) => !b.prefab || !isRuinId(b.prefab.id));
	const standingRuins = buildings.filter((b) => b.prefab && isRuinId(b.prefab.id));
	const rounds: Place[] = [
		// Every street's ends, looking back down it, and where they cross.
		...main.flatMap((s) => [ahead(s.from, s.at, 9, 0), ahead(s.to, s.at, -9, 0)]),
		...side.flatMap((s) => [ahead(s.at, s.from, 0, 9), ahead(s.at, s.to, 0, -9)]),
		...main.flatMap((m) => side.map((s) => ahead(s.at, m.at, 9, 0))),
		// Each house's yard: whichever side of it is furthest from a street.
		...houses.flatMap(yardSpot)
	];
	// ...and a ring round it all, out on the open ground, looking in.
	const xs = [...streets.flatMap((s) => (s.axis === 'x' ? [s.from, s.to] : [s.at]))];
	const zs = [...streets.flatMap((s) => (s.axis === 'z' ? [s.from, s.to] : [s.at]))];
	const reach = (v: readonly number[]) => Math.max(...v.map(Math.abs)) + PLACES.out;
	for (let k = 0; k < PLACES.round; k++) {
		const a = (k / PLACES.round) * 2 * Math.PI;
		rounds.push({ x: Math.sin(a) * reach(xs), z: Math.cos(a) * reach(zs), look: { x: 0, z: 0 } });
	}
	// ...and one round each Flower of Life (#3227), looking out from it: whoever tore it is not far off.
	const { round, off } = PLACES.plant;
	// The hive's own (#4365) are its guards' to see to.
	const flowers = (layout.flowers ?? []).filter((p) => p.kind !== 'hive');
	const plants = flowers.flatMap((p) =>
		Array.from({ length: round }, (_, k) => {
			const a = ((k + p.seed) / round) * 2 * Math.PI;
			const [dx, dz] = [Math.sin(a) * off, Math.cos(a) * off];
			return ahead(p.x + dx, p.z + dz, dx, dz);
		})
	);
	// Each is a place on its rounds as well (#3228). Last, so the others are left up to as long as they ever were.
	flowers.forEach(({ x, z }, plant) => rounds.push({ x, z, look: { x, z }, plant }));
	// Standing ruins further out (#3405): patrolled too, appended last so earlier rounds keep their order.
	rounds.push(...standingRuins.flatMap(yardSpot));
	return { rounds: rounds.filter(stands), hiding: [...hiding, ...plants.filter(stands)] };
}

/** The world a Scout walks in: `layout`'s, with `world`'s boxes in it. */
export function scoutWorld(
	layout: CityLayout,
	world: World,
	sight: RoamWorld,
	bare?: ScoutWorld['bare']
): ScoutWorld {
	const places = scoutPlaces(layout, openGroundOf(layout, world));
	// No Invid sees through a wall between two rooms (#4293).
	const eyes = { ...sight, rooms: roomWalls(layout) };
	return { layout, world, sight: eyes, places, ...(bare ? { bare } : {}) };
}

/** A Scout stood at `spot`, on its rounds, knowing nothing. */
export function scoutAt(
	w: ScoutWorld,
	spot: Spot,
	heading: number,
	id = 1,
	fallen?: (building: number) => boolean
): Scout {
	const ground = openGroundOf(w.layout, w.world, fallen);
	const position = onGround(ground, ground.free(spot));
	// The order of its first round: as if it had last been round them at odd times.
	const rnd = seeded((w.layout.seed ^ 0x2895_0a ^ (id - 1)) >>> 0);
	const been = w.places.rounds.map(() => -Math.round(rnd() * ROUNDS.first * 1000));
	return {
		id,
		position,
		heading,
		before: { position, heading },
		speed: 0,
		walked: 0,
		health: createHealth('grunt'),
		alert: createAlert(),
		claw: null,
		mind: {
			fled: null,
			looked: [],
			place: null,
			been,
			next: longestLeft(w.places.rounds, been, 0, position),
			dwellMs: 0,
			ms: 0,
			way: [],
			thinkMs: 0
		}
	};
}

/** The Scouts a town starts with: one, on its rounds, a good way from `from` and out of sight of it. */
export function startScouts(w: ScoutWorld, from: Vec3): Scout[] {
	const rounds = w.places.rounds.filter((p) => p.plant === undefined);
	const eye = { ...from, y: from.y + SCOUT.eye };
	const hidden = rounds.filter((p) => !clearLine(w.sight, eye, { x: p.x, y: SCOUT.eye, z: p.z }));
	const off = (p: Spot) => Math.abs(apart(p, from) - SCOUT.startOff);
	const [at] = [...(hidden.length ? hidden : rounds)].sort((a, b) => off(a) - off(b));
	return at ? [scoutAt(w, at, toward(at, at.look))] : [];
}

/** The place on its rounds most worth going to: left the longest, a plant of its own counting for more (#3228), less the walk there. */
function longestLeft(
	rounds: readonly Place[],
	been: readonly number[],
	ms: number,
	from: Spot,
	picks?: ScoutPicks
): number {
	let best = 0;
	let most = -Infinity;
	const among: Worth[] = [];
	rounds.forEach((p, k) => {
		const left = Math.min((ms - been[k]!) / 1000, ROUNDS.most);
		const worth =
			left * (p.plant === undefined ? 1 : SCOUT.tend.care) - apart(p, from) / ROUNDS.metresASecond;
		// One it has only just left, or that another is seeing to, is no choice.
		if (picks && left > 0) among.push({ k, worth });
		if (worth > most) {
			most = worth;
			best = k;
		}
	});
	return picks?.round(among) ?? best;
}

/**
 * The place it has not looked in where its quarry is likeliest to be, going by
 * where it lost it and which way it was heading; null when it has looked in all
 * of them. Everything it reads is its own.
 */
function likeliest(
	w: ScoutWorld,
	from: Spot,
	here: Spot,
	mind: ScoutMind,
	taken: readonly number[],
	picks?: ScoutPicks
): number | null {
	let best: number | null = null;
	let least = Infinity;
	const among: Worth[] = [];
	w.places.hiding.forEach((p, k) => {
		const d = apart(p, from);
		if (d > HIDING.within || mind.looked.includes(k) || taken.includes(k)) return;
		const { fled } = mind;
		const ahead =
			fled && d > 1e-6
				? ((p.x - from.x) * fled.x + (p.z - from.z) * fled.z) / (d * Math.hypot(fled.x, fled.z))
				: 0;
		const cost = d * HIDING.fromLost + apart(p, here) * HIDING.fromHere - ahead * HIDING.ahead;
		if (picks) among.push({ k, worth: -cost });
		if (cost < least) {
			least = cost;
			best = k;
		}
	});
	return picks?.place(among, mind.search?.ms ?? 0) ?? best;
}

/** Whether its claw, from where it is, would come down on `q`: in reach, in front, and nothing between. */
function inReach(
	s: Scout,
	q: ScoutQuarry,
	w: ScoutWorld,
	slack: number,
	floorY = s.position.y
): boolean {
	const { claw } = SCOUT;
	const { position: a } = s;
	const { position: b } = q;
	if (
		apart(a, b) > claw.reach + slack ||
		b.y > a.y + claw.high ||
		b.y < Math.min(a.y, floorY) - claw.high
	)
		return false;
	if (Math.abs(wrap(toward(a, b) - s.heading)) > claw.arc) return false;
	// Straight across, or down from as high as it stands, over what is low: a truck, its load
	// (#3151). All the way to them, so a wall they stand just inside of still keeps it off.
	const up = (p: Vec3, by: number) => ({ x: p.x, y: p.y + by, z: p.z });
	return [1.2, SCOUT.size.y].some((from) => !solidBetween(w, up(a, from), up(b, 1.2)));
}

/**
 * Early intercept plan for a fast oncoming quarry (#4574), or null if this Scout
 * should not lead-claw now. Uses only what the Scout sees (`alert.at` and `mind.fled`),
 * never ambushes from behind or the side, and yields when a neighbor's lead claw already
 * covers the same line or time window so a pack never makes an impassable wall.
 */
function leadClawPlan(
	moved: Scout,
	quarry: ScoutQuarry,
	mind: ScoutMind,
	alert: Alert,
	w: ScoutWorld,
	others: readonly Scout[],
	edge: number,
	floorY: number
): ClawLead | null {
	const { lead, reach, high, swipeMs } = SCOUT.claw;
	if (w.leadClaw === false) return null;
	if (quarry.flying || quarry.aloft || quarry.armoured) return null;
	if (alert.glass || !alert.at || alert.seeMs < lead.minSeeMs) return null;
	if (!mind.fled) return null;
	const a = moved.position;
	const b = alert.at;
	if (b.y > a.y + high || b.y < Math.min(a.y, floorY) - high) return null;
	const speed = Math.hypot(mind.fled.x, mind.fled.z);
	if (speed < lead.minSpeed) return null;
	const [dx, dz] = [mind.fled.x / speed, mind.fled.z / speed];
	const [rx, rz] = [a.x - b.x, a.z - b.z];
	const dist = Math.hypot(rx, rz);
	const along = rx * dx + rz * dz;
	if (along <= 0 || dist < 1e-6 || along / dist < lead.aheadCos) return null;
	const cx = b.x + dx * along;
	const cz = b.z + dz * along;
	const perp = Math.hypot(a.x - cx, a.z - cz);
	if (perp > reach) return null;
	// If the line would ram the Scout's body, strike ahead of the body; passing beside, aim for the center of reach.
	const pull =
		perp < lead.clearBody
			? Math.sqrt(Math.max(0, lead.frontReach * lead.frontReach - perp * perp))
			: 0;
	const sHit = along - pull;
	if (sHit <= 0) return null;
	const aim: Spot = { x: b.x + dx * sHit, z: b.z + dz * sHit };
	const up = (p: Spot, by: number): Vec3 => ({ x: p.x, y: a.y + by, z: p.z });
	if (![1.2, SCOUT.size.y].some((from) => !solidBetween(w, up(a, from), up(aim, 1.2)))) return null;
	const { leadErrMs } = scoutEdgeClaw(edge);
	const fast = clamp((speed - lead.minSpeed) / (lead.topSpeed - lead.minSpeed), 0, 1);
	const idealRaiseMs = Math.round(lead.warnMs + lead.extraRaiseMs * fast);
	const tArriveMs = (sHit / speed) * 1000;
	const wantLeadMs = idealRaiseMs + swipeMs * 0.5;
	if (tArriveMs > wantLeadMs || tArriveMs < idealRaiseMs * 0.5) return null;
	// A pack never makes a wall: yield if a neighbor already covers this line or time window,
	// or if a closer idle neighbor is in position to take this exact line on the same tick.
	const packClear = Math.max(lead.packApart, speed * lead.packGapS);
	const myGap = apart(a, aim);
	for (const o of others) {
		if (o.claw?.lead && o.claw.phase !== 'rest' && apart(o.claw.lead.aim, aim) < packClear)
			return null;
		if (
			!o.kind &&
			!o.claw &&
			!o.flight &&
			!o.knocked &&
			o.alert.state === 'spotted' &&
			o.alert.sees &&
			!o.alert.glass &&
			o.alert.seeMs >= lead.minSeeMs
		) {
			const oGap = apart(o.position, aim);
			if (
				oGap <= reach &&
				(oGap < myGap - 0.1 || (Math.abs(oGap - myGap) <= 0.1 && o.id < moved.id))
			)
				return null;
		}
	}
	const rnd = seeded(((moved.id * 0x9e3779b1) ^ Math.round(mind.ms) ^ 0x4574) >>> 0);
	// Triangular error distribution centered on 0, tightening with skill (`edge`).
	const offset = (rnd() + rnd() - 1) * leadErrMs;
	// One it saw late, at speed, leaves it less than it would like; never less warning than `warnMs`.
	const timed = Math.min(idealRaiseMs, tArriveMs - swipeMs * 0.5) + offset;
	return { raiseMs: Math.max(lead.warnMs, Math.round(timed)), aim, line: { x: dx, z: dz } };
}

/** Whether `q` is still on the line a lead swing was committed to (#4574): one that has weaved off it is missed. */
function onLine({ aim, line }: ClawLead, q: ScoutQuarry): boolean {
	const off = (q.position.x - aim.x) * line.z - (q.position.z - aim.z) * line.x;
	return Math.abs(off) <= SCOUT.claw.lead.wide;
}

/** Where its claw comes down: straight ahead, as far as it reaches. */
function clawTip({ position: p, heading }: Scout): Vec3 {
	const { reach } = SCOUT.claw;
	return { x: p.x + Math.sin(heading) * reach, y: p.y + 1.2, z: p.z + Math.cos(heading) * reach };
}

/** Whether a house's wall is all its claw could reach on the way to `q` (#3418): it is as near as it gets, and tears at that. */
function wallInReach(
	s: Scout,
	q: ScoutQuarry,
	w: ScoutWorld,
	fallen?: (building: number) => boolean
): boolean {
	if (Math.abs(wrap(toward(s.position, q.position) - s.heading)) > SCOUT.claw.arc) return false;
	const tip = clawTip(s);
	const near = w.layout.buildings.some(
		(_, id) => !fallen?.(id) && !w.world.fallen?.has(id) && inLot(w, id, tip)
	);
	return near && solidBetween(w, { ...s.position, y: tip.y }, tip);
}

/** `was` one step on, the engine it feels now `engine` (null: none). */
function feltStep(was: Felt | undefined, engine: Pulse | null, dtMs: number): Felt | undefined {
	if (!engine) return was && { ...was, quietMs: was.quietMs + dtMs };
	const fresh = !was || was.quietMs >= SCOUT.startle.lullMs;
	const ms = fresh ? 0 : was.ms + dtMs;
	return { at: engine.at, ms, quietMs: 0, ...(engine.rooted ? { rooted: true as const } : {}) };
}

/** Nearer than this (m) to a torn plant of its own (#3227), it has got there. */
const AT_PLANT = 15;
/**
 * Whether it is still on its way to a torn plant (#3227). It knows where that
 * stands, so however far that is, none of its time to look about goes on the walk.
 */
const plantBound = ({ alert, mind, position }: Pick<Scout, 'alert' | 'mind' | 'position'>) =>
	!!mind.felt?.rooted &&
	alert.state === 'heard' &&
	mind.place === null &&
	!!alert.at &&
	apart(alert.at, mind.felt.at) < 0.01 &&
	apart(position, mind.felt.at) > AT_PLANT;

/** Whether `p` is on building `id`'s own ground. */
function inLot(w: ScoutWorld, id: number, { x, z }: Spot): boolean {
	const { lot } = w.layout.buildings[id]!;
	return x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1;
}

/**
 * Whether one posted at `post`, outside a standing house, has its quarry in there (#3619): it
 * holds the post and watches. One on the roof, or in the open on the lot, it goes for.
 */
export function watchesHouse(
	w: ScoutWorld,
	{ state, at }: Alert,
	post: Place | undefined,
	fallen?: (building: number) => boolean
): boolean {
	const house = post?.building;
	if (house === undefined || state !== 'spotted' || !at || fallen?.(house)) return false;
	// By its height alone, the low eaves of a slanted roof are as good as indoors.
	return w.indoors?.at(at) === house && skyOf(w.layout, w.world, fallen).roofUnder(at) !== house;
}

/**
 * What it sees of `q` with its searching eye out (#3237): in the house, only
 * what the light is on; out of it, only what is in the cone in plain view.
 */
function peeked(w: ScoutWorld, l: PeekLight, q: ScoutQuarry): 'open' | 'glass' | null {
	const parts = PEEK.body.map((up) => ({ ...q.position, y: q.position.y + up }));
	if (parts.some((p) => peekLit(l, p))) return 'glass';
	if (!parts.some((p) => inCone(l, p))) return null;
	if (inLot(w, l.building, q.position)) return null;
	// Through one house and out of the far side is further than this light goes.
	return glimpse(w.sight, l.eye, upright(l.yaw), q, EYES_PEEK) === 'open' ? 'open' : null;
}

/**
 * How a Scout with a searching eye (#3237) looks for `q`: by its `light` while
 * that is out, and hunting without it, in the open only, never in at a window.
 * Undefined, by its open eyes, as ever.
 */
function eyesOf(
	s: Scout,
	w: ScoutWorld,
	light: PeekLight | null,
	eye: Vec3,
	q: ScoutQuarry | null,
	openEyes: AlertTuning
): (() => 'open' | 'glass' | null) | undefined {
	if (!w.peek || s.alert.state !== 'heard') return undefined;
	if (!q) return () => null;
	if (light) return () => peeked(w, light, q);
	return () => (glimpse(w.sight, eye, upright(s.heading), q, openEyes) === 'open' ? 'open' : null);
}

/** Nobody to see: out past the end of any look. */
const NOBODY: ScoutQuarry = { position: { x: 1e9, y: 0, z: 0 }, afoot: true };

const solidBetween = (w: ScoutWorld, a: Vec3, b: Vec3): boolean => {
	// guide/alert's line stops half a metre short of its end: carry it on by that.
	const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
	if (d < 1e-6) return false;
	const k = (d + 0.5) / d;
	return !clearLine(w.sight, a, {
		x: a.x + (b.x - a.x) * k,
		y: a.y + (b.y - a.y) * k,
		z: a.z + (b.z - a.z) * k
	});
};

/**
 * One fixed step of `was` in `w`, after `quarry` (null: nobody). `fallen` says
 * which buildings are down: it walks over those. `pulses` is all the
 * protoculture at work this step, whoever's: what is in its reach, it feels.
 * `taken` are the places the others are looking in (#2906): it looks elsewhere.
 * `plants` is what it knows of its own plants (#3228). `peeked` are the houses
 * others have a searching eye in (#3237): one light a house, so it keeps its own in.
 * `others` are the rest of them that are up: it lands clear of those (#3301).
 * `rumbles` are the houses about to come down: it gets away from one it is at (#3418).
 * `picks` settles what it does next in place of the shipped order (#3507, tools only).
 * `armed`: whether it has its discs (#3895), where there is a run to carry them.
 * `heed` is what it does about something it noticed (#4059), with nothing else to do but its rounds.
 */
export function stepScout(
	was: Scout,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	fallen?: (building: number) => boolean,
	pulses: readonly Pulse[] = [],
	taken: readonly number[] = [],
	plants: Plants = NO_PLANTS,
	peeked: readonly number[] = [],
	others: readonly Scout[] = [],
	rumbles: readonly Rumble[] = [],
	picks?: ScoutPicks,
	shelter?: Shelter,
	armed = false,
	heed?: Heed
): ScoutStep {
	const before = { position: was.position, heading: was.heading };
	if (!scoutUp(was)) return dead(was, w, dtMs, fallen);
	const dt = dtMs / 1000;
	const sky = skyOf(w.layout, w.world, fallen);
	/** The roof it is on (#3301), while there is one. */
	const on = was.roof !== undefined && sky.roof(was.roof) ? was.roof : undefined;
	const ground = on === undefined ? sky.ground : sky.roof(on)!;
	const here = was.position;
	if (was.knocked) {
		const speed = Math.hypot(was.knocked.vx, was.knocked.vz);
		const to = { x: here.x + was.knocked.vx * dt, z: here.z + was.knocked.vz * dt };
		const spot = speed > 1e-6 ? stepOn(ground, here, to, speed * dt) : here;
		const y = eased(here.y, ground.height(spot.x, spot.z), SCOUT.climb * dt);
		const next = stepKnocked(was.knocked, dtMs);
		const rest = unKnocked(unroofed(was));
		const now: Scout = {
			...rest,
			position: { x: spot.x, y, z: spot.z },
			before,
			speed: 0,
			claw: null,
			mind: { ...untending(unpeeked(was.mind)), ms: was.mind.ms + dtMs, thinkMs: 0, way: [] },
			...(on === undefined ? {} : { roof: on }),
			...(next ? { knocked: next } : {})
		};
		return bleeding(was, now, w, dtMs);
	}
	/** What it was told (#3424): to stand and look, to go round by somewhere first, to leave a cell alone. */
	const { look: halts, via, leave, post } = was.told ?? {};
	if (leave?.length)
		pulses = pulses.filter((p) => !p.loose || !leave.some((at) => apart(at, p.at) < LEFT_ALONE));

	// What it feels, and what it sees.
	const eye = { x: here.x, y: here.y + SCOUT.eye, z: here.z };
	const pulse = feltFrom(eye, pulses);
	const engine = pulse?.runs ? pulse : null;
	// Raw protoculture (#2900) is what it is out here for: it has eyes for nobody but one right on top of it.
	const light = peekLight(was, w);
	const had = was.alert.state === 'spotted' && was.alert.sees ? was.alert.at : null;
	// ...and so an engine with nobody at it (#3816).
	const drawn =
		!!(pulse?.loose || pulse?.empty) &&
		!!quarry &&
		apart(here, quarry.position) > SCOUT.sure &&
		!(had && picks?.stays(had, pulse));
	if (drawn) quarry = null;
	const edge = was.edge ?? 0;
	const openEyes = scoutEdgeEyes(edge);
	const downEyes = edge ? { ...openEyes, cone: SCOUT.tend.cone, near: 0 } : EYES_DOWN;
	const peekEyes = edge
		? { ...openEyes, cone: PEEK.half, near: 0, spotMs: Math.min(PEEK.spotMs, openEyes.spotMs) }
		: EYES_PEEK;
	const looked = stepAlert(
		plantBound(was) ? { ...was.alert, ms: 0 } : was.alert,
		w.sight,
		eye,
		upright(was.heading),
		{ ...(quarry ?? NOBODY), ...(pulse ? { noise: [pulse] } : {}) },
		dtMs,
		was.mind.tends ? downEyes : light ? peekEyes : openEyes,
		null,
		eyesOf(was, w, light, eye, quarry, openEyes)
	);
	let alert = placed(looked.alert, quarry, sky);
	let mind: ScoutMind = {
		...untending(was.mind),
		ms: was.mind.ms + dtMs,
		thinkMs: was.mind.thinkMs - dtMs
	};
	if (plants.minded.length) mind = minding(w.places.rounds, mind, plants.minded, here, picks);
	const has = alert.state === 'spotted' && alert.sees;
	const lastFelt = mind.felt;
	const felt = feltStep(lastFelt, engine, dtMs);
	if (felt) mind = { ...mind, felt };
	// Something is there, and it has not made out what, or an engine has just started: it stops
	// and looks at it. One it is already coming for, it comes for.
	const startled = !!felt && felt.ms < SCOUT.startle.ms && alert.state === 'heard';
	/** Something it noticed (#4059): after all it senses of a quarry or Protoculture, and all it is told. */
	const noticed = alert.state === 'unaware' && !was.told ? heed : undefined;
	// A house is coming down on it: that before anything (#3418).
	const falls = was.flight ? undefined : shakenBy(rumbles, here, has);
	const flees = falls ? clearOfFall(falls, here, sky.ground.free) : null;
	const glimpsed = flees
		? null
		: halts
			? halts
			: engine
				? startled
					? engine.at
					: null
				: alert.sees && !has && quarry
					? quarry.position
					: noticed && !noticed.to
						? noticed.look
						: null;
	/** It goes round by there, while it is after anybody. */
	const detour = alert.state === 'unaware' ? undefined : via;

	// Which way its quarry goes, off two looks running.
	if (has && was.alert.sees && was.alert.state === 'spotted' && was.alert.at && alert.at) {
		const dx = alert.at.x - was.alert.at.x;
		const dz = alert.at.z - was.alert.at.z;
		mind = { ...mind, fled: Math.hypot(dx, dz) / dt > 1 ? { x: dx / dt, z: dz / dt } : null };
	} else if (engine && lastFelt?.quietMs === 0) {
		const dx = engine.at.x - lastFelt.at.x;
		const dz = engine.at.z - lastFelt.at.z;
		mind = { ...mind, fled: Math.hypot(dx, dz) / dt > 1 ? { x: dx / dt, z: dz / dt } : null };
	}

	// Where it felt an engine there is a Cyclone: it stops short of that, as of its quarry.
	const atEngine = (p: Spot) => !!felt && apart(p, felt.at) < 0.01;
	const watchingHouse = !engine && watchesHouse(w, alert, post, fallen);
	/** The Flower of Life its spotted quarry shelters inside (#3733): it comes up to the edge and waits. */
	const shelteredAt =
		!flees && !watchingHouse && alert.state === 'spotted'
			? shelteredIn(w.layout.flowers, shelter, alert.at)
			: null;
	/** Shoved inside the shelter edge by the crowd: step back out to the edge so the plant stays clear. */
	const edgeOut =
		shelteredAt && !glimpsed && !detour && apart(here, shelteredAt) < FLOWERS.shelterRadius + 0.6
			? (() => {
					const a = apart(shelteredAt, here) > 1e-3 ? toward(shelteredAt, here) : was.id * 2.4;
					return ground.free({
						x: shelteredAt.x + Math.sin(a) * SCOUT.shelter,
						z: shelteredAt.z + Math.cos(a) * SCOUT.shelter
					});
				})()
			: null;
	/** A Flower of Life standing between it and a quarry outside the zone: it goes round the edge for a clear line. */
	const blockedBy =
		!flees && !glimpsed && !detour && !watchingHouse && !shelteredAt && has
			? shelterBetween(w.layout.flowers, shelter, here, alert.at)
			: null;
	const skirtOf = (p: Spot, to: Spot): Spot => {
		const aHere = apart(p, here) > 1e-3 ? toward(p, here) : wrap(toward(p, to) + Math.PI);
		const aTarget = toward(p, to);
		const diff = wrap(aTarget - aHere);
		const side =
			Math.abs(Math.abs(diff) - Math.PI) < 0.05 ? (was.id % 2 ? 1 : -1) : Math.sign(diff) || 1;
		const a = aHere + side * Math.min(Math.abs(diff), 0.75);
		return ground.free({
			x: p.x + Math.sin(a) * SCOUT.shelter,
			z: p.z + Math.cos(a) * SCOUT.shelter
		});
	};
	// What it is after now, and whether it has got there and looked.
	const goalOf = (m: ScoutMind): { at: Spot | Vec3; look: Spot | null } => {
		if (flees) return { at: flees, look: null };
		if (glimpsed) return { at: here, look: glimpsed };
		if (detour) return { at: detour, look: null };
		if (watchingHouse) return { at: post!, look: alert.at! };
		if (edgeOut && alert.at) return { at: edgeOut, look: alert.at };
		if (shelteredAt && alert.at) return { at: shelteredAt, look: alert.at };
		if (blockedBy && alert.at) return { at: skirtOf(blockedBy, alert.at), look: alert.at };
		if (alert.state === 'spotted' && alert.at)
			return { at: alert.at, look: has || atEngine(alert.at) ? alert.at : null };
		// Told to watch a door (#3424), it does, but for what it sees or feels itself.
		if (post && !engine) return { at: post, look: post.look };
		if (alert.state === 'heard') {
			const place = m.place === null ? null : w.places.hiding[m.place]!;
			const at = place ?? searchGoal(m.search) ?? alert.at;
			if (at) return { at, look: place?.look ?? (atEngine(at) ? at : null) };
		}
		if (noticed?.to) return { at: noticed.to, look: noticed.look };
		const round = w.places.rounds[m.next];
		return { at: round ?? here, look: round?.look ?? null };
	};
	let goal = goalOf(mind);
	/** The plant of its own it is on its rounds to, or at (#3228). */
	const plantOf = (m: ScoutMind) =>
		alert.state === 'unaware' && !glimpsed && !post && !noticed
			? w.places.rounds[m.next]?.plant
			: undefined;
	const plant = plantOf(mind);
	const { tend } = SCOUT;
	/** Whether it is up on what `p` is up on, or down where `p` is (#3301). */
	const level = (p: Spot | Vec3) => roofOf(sky, p) === on;
	const arrived =
		!flees &&
		!glimpsed &&
		!detour &&
		!was.flight &&
		(level(goal.at) || !!mind.stuck) &&
		(apart(ground.free(goal.at), here) < SCOUT.there ||
			(atEngine(goal.at) && apart(goal.at, here) < SCOUT.stand + 0.1) ||
			// Bent over it, a shove from another in passing does not have it start again.
			(plant !== undefined && apart(goal.at, here) < tend.off + (was.mind.tends ? 0.6 : 0.1)));
	mind = { ...mind, dwellMs: arrived ? mind.dwellMs + dtMs : 0 };
	// At the side of a house, still hunting, its searching eye comes out (#3237), and stays out while
	// it stops on somebody it is not yet sure of.
	const house = engine || alert.state !== 'heard' ? undefined : peekable(w, mind, fallen);
	if (house === undefined || !(arrived || glimpsed)) mind = unpeeked(mind);
	else if (
		mind.peek === undefined &&
		!peeked.includes(house) &&
		arrived &&
		!glimpsed &&
		was.speed < PEEK.still
	)
		mind = { ...mind, peek: house, dwellMs: 0 };
	const bare = plant !== undefined && plants.bare.includes(plant);
	const dwells = plant === undefined ? SCOUT.dwellMs.rounds : bare ? tend.bareMs : tend.ms;

	// Nothing to search for while it has it, or feels it running.
	if (alert.state === 'spotted' || engine) {
		if (mind.search) mind = unsearched(mind);
	} else if (alert.state === 'heard') {
		// It lost its quarry, or was shot from out of sight: either way it goes and looks,
		// and a new lead starts the looking over.
		if (mind.search && alert.at && apart(alert.at, mind.search.from) > 1) mind = unsearched(mind);
		let picked = mind.place;
		const search = stepSearch(mind.search, {
			searcher: SCOUT_SEARCH,
			was: mind.search ? was.alert.state : 'spotted',
			now: alert.state,
			at: alert.at,
			world: false,
			there: arrived && mind.dwellMs >= (mind.peek === undefined ? SCOUT.dwellMs.search : PEEK.ms),
			next: () => {
				picked = likeliest(w, mind.search!.from, here, mind, taken, picks);
				const p = picked === null ? null : w.places.hiding[picked]!;
				return p && { x: p.x, y: 0, z: p.z };
			},
			dtMs: plantBound({ alert, mind, position: here }) ? 0 : dtMs,
			r: () => 0
		});
		if (search) {
			const moved = picked !== mind.place;
			mind = {
				...(moved ? unpeeked(mind) : mind),
				search,
				...(moved && picked !== null
					? { place: picked, looked: [...mind.looked, picked], dwellMs: 0, thinkMs: 0 }
					: {})
			};
		} else {
			// It has looked everywhere it can think of: back to its rounds.
			alert = createAlert();
			const next = longestLeft(w.places.rounds, mind.been, mind.ms, here, picks);
			mind = { ...unfelt(unsearched(mind)), fled: null, next, dwellMs: 0, thinkMs: 0 };
		}
	} else if (arrived && !post && !noticed && mind.dwellMs >= dwells) {
		const been = mind.been.map((t, k) => (k === mind.next ? mind.ms : t));
		mind = {
			...mind,
			been,
			next: longestLeft(w.places.rounds, been, mind.ms, here, picks),
			dwellMs: 0,
			thinkMs: 0
		};
	}
	if (alert.state !== was.alert.state) mind = { ...unpeeked(mind), dwellMs: 0, thinkMs: 0 };
	goal = goalOf(mind);
	const atPlant = plantOf(mind) !== undefined;
	if (atPlant && !bare && mind.dwellMs > 0) mind = { ...mind, tends: true };

	const speedTuning = scoutEdgeSpeed(edge);
	const { rounds, search, chase } = speedTuning;
	// Over the bare sand it hurries, on its rounds or to a torn plant (#3227).
	const hurries =
		!!w.bare?.(here) &&
		!noticed &&
		(alert.state === 'unaware' || plantBound({ alert, mind, position: here }));
	const pace =
		alert.state === 'spotted' || flees
			? chase
			: engine
				? search + (chase - search) * closeness(eye, engine)
				: hurries
					? Math.max(SCOUT.sand, chase)
					: alert.state === 'heard' || post
						? search
						: rounds;
	// Badly hurt, it limps (#3236).
	const goes = w.bleeds && isSmoking(was.health) ? pace * BLEED.limp : pace;

	/** Whom it keeps clear of where it lands: the rest of them, and its quarry. */
	const clearOf: Taken[] =
		!was.flight && was.flyMs !== undefined ? [] : others.flatMap((o) => landsBy(sky, was, o, 0.2));
	if (has) clearOf.push({ ...alert.at!, by: SCOUT.stand + 0.8 });
	if (shelteredAt)
		clearOf.push({ x: shelteredAt.x, y: 0, z: shelteredAt.z, by: FLOWERS.shelterRadius + 0.8 });

	/** What it is after is its quarry itself, there before its eyes. */
	const hunts = has && !flees && !glimpsed && !detour && !shelteredAt && !blockedBy;
	if (!hunts || watchingHouse) mind = shutOut(mind, hunts);
	/** It goes for where it sees its quarry, or last did. */
	const afterThem =
		alert.state === 'spotted' &&
		!!alert.at &&
		!flees &&
		!glimpsed &&
		!detour &&
		!watchingHouse &&
		!shelteredAt &&
		!blockedBy;

	// The way there.
	let flies: Landing | null = null;
	if (glimpsed || was.flight) mind = { ...mind, way: [], thinkMs: 0 };
	else if (mind.thinkMs <= 0) {
		const roof = roofOf(sky, goal.at);
		const to: Landing = roof === undefined ? goal.at : { ...sky.roof(roof)!.free(goal.at), roof };
		let way = ground.way(here, to);
		// Where the way ends it could not strike them: it goes where it could, if there is anywhere (#3995).
		const sideways =
			afterThem && roof === on
				? wayAside(was, way.at(-1) ?? here, alert.at!, ground, w)
				: undefined;
		if (sideways) way = sideways;
		const rested = was.flyMs === undefined && !was.claw;
		const trip = { here, on, goal: to, way, pace: goes, taken: clearOf };
		const flight = rested ? flightTo(sky, trip) : null;
		// Not rested, it cannot tell yet whether it could fly up there: as it was.
		if (hunts && quarry && !watchingHouse && (rested || roof === on))
			mind = shutOut(mind, !flight && !clawsFrom(was, way.at(-1) ?? here, ground, quarry, w));
		if (flight) {
			const k = way.indexOf(flight.from);
			way = way.slice(0, k + 1);
			// It takes off from a stand.
			if (k < 0 || apart(flight.from, here) < SCOUT.there * 0.5) {
				way = [];
				if (was.speed < 1) flies = flight.to;
			}
		}
		const stuck = roof !== on && rested && !flight;
		mind = {
			...straightOn(unstuck(mind)),
			way,
			thinkMs: SCOUT.thinkMs,
			...(stuck ? { stuck } : {}),
			...(sideways && !flight ? { aside: true as const } : {})
		};
	}
	let { way } = mind;
	while (way.length > 1 && apart(way[0]!, here) < 0.6) way = way.slice(1);
	if (way !== mind.way) mind = { ...mind, way };

	// Its body: turned the way it goes, or at what it looks at once it is there.
	const to = way[0] ?? here;
	const left = way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : here), 0);
	// It never climbs onto its quarry, nor into a sacred Flower of Life it shelters in (#3733).
	const waitingEdge = !!shelteredAt && !edgeOut && !flees && !glimpsed && !detour && !watchingHouse;
	/** Stepping to the side to get at its quarry (#3995): it faces the way it goes till it is there. */
	const aside = !!mind.aside && afterThem;
	const near =
		flees || aside || !level(goal.at) || !!blockedBy || !!edgeOut
			? Infinity
			: waitingEdge
				? Math.min(apart(here, shelteredAt) - SCOUT.shelter, apart(here, alert.at!) - SCOUT.stand) +
					SCOUT.stand
				: has && !watchingHouse
					? apart(here, alert.at!)
					: atPlant || (!glimpsed && atEngine(goal.at))
						? apart(here, goal.at)
						: Infinity;
	const short = atPlant ? tend.off : SCOUT.stand;
	const { fled } = mind;
	// Hysteresis at the shelter edge so neighbor shoves do not make waiting Scouts twitch.
	const edgeGap = waitingEdge && was.speed < 0.2 ? 0.3 : 0;
	// Planted for a lead swing (#4574), but never under a falling house.
	const leadSwing = was.claw && was.claw.phase !== 'rest' && !flees ? was.claw.lead : undefined;
	const going =
		!was.flight &&
		!scoutFiring(was) &&
		!leadSwing &&
		near > short + edgeGap &&
		left > ((has && !watchingHouse) || aside ? 0.05 : SCOUT.there * 0.5);
	const facing = was.flight
		? apart(was.flight.to, here) > 1
			? toward(here, was.flight.to)
			: was.heading
		: leadSwing && apart(here, leadSwing.aim) > 0.1
			? toward(here, leadSwing.aim)
			: going && (near > SCOUT.claw.reach || way.length > 1)
				? toward(here, to)
				: goal.look && apart(goal.look, here) > 0.3
					? toward(here, goal.look) +
						(has || mind.tends
							? 0
							: mind.peek === undefined
								? sweeping(mind.dwellMs)
								: peekSweep(mind.dwellMs))
					: fled
						? Math.atan2(fled.x, fled.z) + sweeping(mind.dwellMs)
						: was.heading + (sweeping(mind.dwellMs) - sweeping(Math.max(0, mind.dwellMs - dtMs)));
	const off = wrap(facing - was.heading);
	const committed =
		!!was.claw && was.claw.phase !== 'rest' && !(was.claw.lead && was.claw.phase === 'raise');
	const turn = speedTuning.turn * (committed ? SCOUT.claw.turn : 1) * dt;
	const heading = wrap(was.heading + clamp(off, -turn, turn));
	const room = near < Infinity ? Math.max(0, near - short) : left;
	// Pulling up behind a quarry on the move, it keeps the quarry's own pace.
	const pull =
		has && !watchingHouse && !flees && !waitingEdge && !blockedBy && fled
			? Math.max(0, fled.x * Math.sin(heading) + fled.z * Math.cos(heading))
			: 0;
	const wish = going
		? Math.min(goes, pull + Math.sqrt(2 * SCOUT.brake * room)) *
			Math.max(SCOUT.about, Math.cos(wrap(toward(here, to) - heading)))
		: 0;
	const speed = eased(was.speed, wish, (wish > was.speed ? speedTuning.accel : SCOUT.brake) * dt);
	const gone = Math.min(speed * dt, going ? left : 0);
	const ahead = {
		x: here.x + Math.sin(heading) * gone,
		z: here.z + Math.cos(heading) * gone
	};
	const spot = stepOn(ground, here, ahead, Math.max(speed, goes) * dt);
	const y = eased(here.y, ground.height(spot.x, spot.z), SCOUT.climb * dt);
	if (was.flight?.phase === 'air') {
		const flier = { ...was, heading, flight: was.flight };
		const { down, hit, ...air } = flyOn(sky, flier, clearOf, dtMs, has);
		const { flight, position } = air;
		const { roof } = flight.to;
		const up: Scout = { ...unroofed(was), ...air, before, alert, mind };
		const now: Scout = down
			? { ...up, speed: 0, flyMs: FLY.restMs, ...(roof === undefined ? {} : { roof }) }
			: up;
		return {
			...bleeding(was, now, w, dtMs, { ...position, y: under(sky, position) }),
			// Its feet come down.
			...(down ? { step: position, landed: { at: position, speed: hit } } : {}),
			...(looked.raised ? { raised: looked.raised } : {})
		};
	}
	const position = { x: spot.x, y, z: spot.z };
	const walked = was.walked + apart(position, here);
	const steps = Math.floor(walked / SCOUT.stride) > Math.floor(was.walked / SCOUT.stride);

	// Its claw, at what it sees in reach.
	let moved: Scout = {
		...unroofed(was),
		position,
		heading,
		before,
		speed,
		walked,
		alert,
		mind,
		...standing(sky, was, position, flies, dtMs),
		...(on === undefined ? {} : { roof: on })
	};
	// Never claw at somebody in or behind its own Flower of Life (#3733): a claw going up is called off.
	const barred = holdsFire(shelter, [moved.position], [quarry?.position, has ? alert.at : null]);
	let claw = was.claw && { ...was.claw, ms: was.claw.ms + dtMs };
	if (barred && claw && claw.phase !== 'rest') claw = null;
	let struck = false;
	let clawed: Vec3 | undefined;
	const tears = () => !going && level(goal.at) && wallInReach(moved, quarry!, w, fallen);
	const clawTiming = scoutEdgeClaw(edge);
	const floorY = on === undefined ? position.y : sky.roof(on)!.surface(position.x, position.z);
	// Its discs (#3895), at one it sees and cannot get to. They come before tearing at the wall in the way.
	const aims =
		armed && hunts && mind.shut && quarry && !barred && !moved.flight && scoutUp(moved)
			? inReach(moved, quarry, w, 0, floorY)
				? null
				: quarry.position
			: null;
	const shot = stepScoutDiscs(
		{ ...moved, ...(was.discs ? { discs: was.discs } : {}) },
		aims,
		!claw,
		w.sight,
		dtMs
	);
	if (shot.discs) moved = { ...moved, discs: shot.discs };
	if (!claw && !scoutFiring(moved) && !barred && !moved.flight && !flees && has && quarry) {
		const packCovered = others.some(
			(o) =>
				o.claw?.lead &&
				o.claw.phase !== 'rest' &&
				apart(o.claw.lead.aim, quarry.position) < SCOUT.claw.lead.packApart
		);
		if (!packCovered && (inReach(moved, quarry, w, 0, floorY) || tears()))
			claw = { phase: 'raise', ms: 0 };
		else {
			const lead = leadClawPlan(moved, quarry, mind, alert, w, others, edge, floorY);
			if (lead) claw = { phase: 'raise', ms: 0, lead };
		}
	} else if (claw?.phase === 'raise' && claw.ms >= (claw.lead?.raiseMs ?? clawTiming.raiseMs))
		claw = { phase: 'swipe', ms: 0, ...(claw.lead ? { lead: claw.lead } : {}) };
	else if (claw?.phase === 'swipe') {
		if (
			claw.lead &&
			!claw.lead.hit &&
			quarry &&
			onLine(claw.lead, quarry) &&
			inReach(moved, quarry, w, SCOUT.claw.slack, floorY)
		) {
			struck = true;
			claw = { ...claw, lead: { ...claw.lead, hit: true } };
		}
		if (claw.ms >= SCOUT.claw.swipeMs) {
			if (!claw.lead) {
				struck = !!quarry && inReach(moved, quarry, w, SCOUT.claw.slack, floorY);
				if (!struck) clawed = clawTip(moved);
			} else if (!claw.lead.hit) clawed = clawTip(moved);
			claw = { phase: 'rest', ms: 0 };
		}
	} else if (claw?.phase === 'rest' && claw.ms >= clawTiming.restMs) claw = null;

	return {
		...bleeding(was, { ...moved, claw }, w, dtMs),
		...(steps ? { step: position } : {}),
		...(looked.raised ? { raised: looked.raised } : {}),
		...(struck ? { struck: true as const } : {}),
		...(clawed ? { clawed } : {}),
		...(shot.fires ? { fires: shot.fires } : {})
	};
}

/** Whether its claw would reach `q` from `spot`, turned to them (#3895). */
function clawsFrom(
	s: Scout,
	spot: Spot,
	ground: OpenGround,
	q: ScoutQuarry,
	w: ScoutWorld
): boolean {
	const position = onGround(ground, spot);
	return inReach({ ...s, position, heading: toward(position, q.position) }, q, w, 0);
}

/**
 * The way to where its claw would reach `at` with nothing between (#3995), when it would not
 * from `end`, where its way there comes out: a pillar can be in the way at `end` and not a
 * step to the side. None at all to go when here will do; undefined when `end` will, or
 * nowhere will. It goes by `at`, where it believes its quarry is, and what stands there.
 */
function wayAside(
	s: Scout,
	end: Spot,
	at: Vec3,
	ground: OpenGround,
	w: ScoutWorld
): Spot[] | undefined {
	const q: ScoutQuarry = { position: at, afoot: true };
	const strikes = (p: Spot) => clawsFrom(s, p, ground, q, w);
	if (strikes(end)) return undefined;
	if (strikes(s.position)) return [];
	const spots: Spot[] = [];
	for (let k = 0; k < STRIKE.round; k++) {
		const a = (k * 2 * Math.PI) / STRIKE.round;
		// As near what stands there as its body goes, nearer than its way is laid.
		const p = ground.out({
			x: at.x + Math.sin(a) * SCOUT.stand,
			z: at.z + Math.cos(a) * SCOUT.stand
		});
		if (apart(p, at) <= SCOUT.claw.reach && apart(ground.free(p), p) < STRIKE.lean) spots.push(p);
	}
	const spot = spots.sort((a, b) => apart(a, end) - apart(b, end)).find(strikes);
	if (!spot) return undefined;
	const way = ground.way(s.position, spot);
	return apart(way.at(-1) ?? s.position, spot) < STRIKE.lean ? [...way, spot] : undefined;
}

/** `mind` with no step to the side to take (#3995). */
function straightOn(mind: ScoutMind): ScoutMind {
	if (!mind.aside) return mind;
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = { ...mind };
	delete out.aside;
	return out;
}

/** `mind` with its quarry out of its reach, or not (#3895). */
function shutOut(mind: ScoutMind, shut: boolean): ScoutMind {
	if (shut === !!mind.shut) return mind;
	if (shut) return { ...mind, shut };
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = { ...mind };
	delete out.shut;
	return out;
}

/** The building whose roof `p` is on (#3301): a place it knows only on plan is on the ground. */
const roofOf = (sky: Sky, p: Spot | Vec3): number | undefined =>
	'y' in p ? sky.roofUnder(p) : undefined;
/** How high what is under `p` is, out in the air. */
const under = (sky: Sky, p: Vec3): number => {
	const roof = sky.roofUnder(p);
	return (roof === undefined ? sky.ground : sky.roof(roof)!).height(p.x, p.z);
};

/** How high what is under `p` is, a roof or the ground: where the light of a ball of thrust falls (#3301). */
export const floorUnder = (
	w: Pick<ScoutWorld, 'layout' | 'world'>,
	p: Vec3,
	fallen?: (building: number) => boolean
): number => under(skyOf(w.layout, w.world, fallen), p);

/** How far apart the middles of `a` and `b` are kept (m): out from under an Enforcer's feet (#3426), and a Shock Trooper's elbows. */
const keptApart = (a: Scout, b: Scout): number =>
	a.enforcer || b.enforcer
		? SCOUT.apart.giant
		: SCOUT.apart.least + ((a.trooper ? 1 : 0) + (b.trooper ? 1 : 0)) * TROOPER_ELBOW;

/**
 * Where `s` is, and where it is about to land, for `me` to keep clear of (#3301), by `more` than
 * `scoutsApart` would shove it off from there: landing any nearer, it never gets its feet down (#4346).
 */
export function landsBy(sky: Sky, me: Scout, s: Scout, more: number): Taken[] {
	const by = keptApart(me, s) + more;
	const { flight, position } = s;
	if (!flight || flight.phase === 'out') return [{ ...position, by, left: 0 }];
	const { to } = flight;
	return [
		{ ...position, by },
		{ x: to.x, y: heightAt(sky, to), z: to.z, by, left: apart(position, to) }
	];
}

/** `s` with nothing of its flight, its roof or its discs on it, for this step to say again. */
function unroofed(s: Scout): Scout {
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.flight;
	delete out.roof;
	delete out.flyMs;
	delete out.discs;
	return out;
}

/** `mind` not stuck (#3301). */
function unstuck(mind: ScoutMind): ScoutMind {
	if (!mind.stuck) return mind;
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = { ...mind };
	delete out.stuck;
	return out;
}

/** What `was`, on its feet at `position`, has of a flight a step on (#3301): begun for `to`, its ball swelling, or going out. */
function standing(
	sky: Sky,
	was: Scout,
	position: Vec3,
	to: Landing | null,
	dtMs: number
): Pick<Scout, 'flight' | 'flyMs'> {
	const rests = was.flyMs === undefined ? 0 : was.flyMs - dtMs;
	const rest = rests > 0 ? { flyMs: rests } : {};
	const f = was.flight;
	if (!f) return to ? { flight: { phase: 'swell', ms: 0, to, vy: 0, legs: 0 } } : rest;
	const ms = f.ms + dtMs;
	if (f.phase === 'out') return ms < FLY.outMs ? { ...rest, flight: { ...f, ms } } : rest;
	if (ms < FLY.swellMs) return { flight: { ...f, ms } };
	// It leaves the ground only for somewhere that is still there, and still in reach.
	const goes =
		(f.to.roof === undefined || !!sky.roof(f.to.roof)) &&
		flightMs(sky, position, f.to) <= FLY.longestMs;
	return { flight: { ...f, phase: goes ? 'air' : 'out', ms: 0 } };
}

/** A step of one that is down: it stops, and falls if it was up in the air (#3301), or on a roof that has gone. */
function dead(
	was: Scout,
	w: ScoutWorld,
	dtMs: number,
	fallen?: (building: number) => boolean
): ScoutStep {
	const { position } = was;
	const before = { position, heading: was.heading };
	const gone = was.roof !== undefined && !!fallen?.(was.roof);
	const falls = was.flight?.phase === 'air' || was.drop !== undefined || gone;
	if (was.fell && !falls) return { scout: was };
	const { drop, ...rest } = unKnocked(unroofed(was));
	const still: Scout = { ...rest, before, speed: 0, claw: null, fell: true as const };
	const kept = was.roof === undefined || gone ? {} : { roof: was.roof };
	const first = was.fell ? {} : { down: position };
	// It hit the ground a step ago: now it is still there.
	if (!falls || drop === 0) return { ...bleeding(was, { ...still, ...kept }, w, dtMs), ...first };
	const sky = skyOf(w.layout, w.world, fallen);
	// Shot out of the sky (#3431), it was on its way down already.
	const fell = dropOn(sky, position, drop ?? (was.flight?.sky ? -was.flight.vy : 0), dtMs);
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

/** `now`, a step on from `was`, with what it bled in it (#3236), where the Invid do. */
export function bleeding(
	was: Scout,
	now: Scout,
	w: ScoutWorld,
	dtMs: number,
	/** Where what it bleeds falls: at its feet, or on what it flies over. */
	at: Vec3 = now.position
): Pick<ScoutStep, 'scout' | 'bled'> {
	if (!w.bleeds) return { scout: now };
	const { bleed, bled } = stepBleed(was, at, now, dtMs);
	return { scout: { ...now, bleed }, ...(bled.length ? { bled } : {}) };
}

/** Remaining ground distance along `s`'s current path (`mind.way`), m. */
function wayLeft(s: Scout): number {
	const { way } = s.mind;
	let d = 0;
	for (let k = 0; k < way.length; k++) d += apart(way[k]!, k ? way[k - 1]! : s.position);
	return d;
}

/**
 * How much each of `a` and `b` gives way when they meet within `SCOUT.apart.least`.
 * Two moving Scouts cannot split 50/50 at an opening one Scout wide without wedging
 * each other against its corners (#3618): the one closer along its own way (tie-broken
 * by id) keeps its line and the other yields, forming a strict total order.
 */
function apartSplit(a: Scout, b: Scout, held?: number): readonly [number, number] {
	// One the Regis is in (#3916) stands where it is, but from under an Enforcer's feet.
	if ((a.id === held && !b.enforcer) || (b.id === held && !a.enforcer))
		return a.id === held ? [0, b.royal ? 0 : 1] : [a.royal ? 0 : 1, 0];
	// A Royal Command Battloid (#3432) is never shoved along, nor is an Enforcer (#3426), which shoves the rest. A Soldier (#3424) or a Shock Trooper (#3425) gives way to neither a Scout nor a Royal.
	if (a.enforcer || b.enforcer || a.royal || b.royal || !a.kind !== !b.kind) {
		const yields = (s: Scout, o: Scout) =>
			s.enforcer || s.royal ? 0 : o.enforcer ? 1 : s.kind ? 0 : 1;
		return [yields(a, b), yields(b, a)];
	}
	// Two of those are as good as two Scouts to each other (#3967), but one half out of the ground stays over its hole.
	const holed = (s: Scout) => !!s.trooper && s.trooper.phase !== 'up';
	if (holed(a) || holed(b)) return [holed(a) ? 0 : 1, holed(b) ? 0 : 1];
	// In the air too (#4346): of two up there, the one nearer where it lands keeps its line.
	if (a.flight?.phase === 'air' && b.flight?.phase === 'air') {
		const diff = apart(a.position, a.flight.to) - apart(b.position, b.flight.to);
		return (Math.abs(diff) > 1e-6 ? diff < 0 : a.id < b.id) ? [0, 1] : [1, 0];
	}
	// One planted in a committed lead swing (#4574) holds its ground so neighbors yield round it.
	const planted = (s: Scout) => !!s.claw?.lead && s.claw.phase !== 'rest';
	if (planted(a) !== planted(b)) return planted(a) ? [0, 1] : [1, 0];
	// Stationary bodies share the shove symmetrically, and one in the air with one that is not.
	if (a.speed <= 0.1 || b.speed <= 0.1 || !a.mind.way.length || !b.mind.way.length)
		return [0.5, 0.5];
	const diff = wayLeft(a) - wayLeft(b);
	const aLeads = Math.abs(diff) > 1e-6 ? diff < 0 : a.id < b.id;
	return aLeads ? [0, 1] : [1, 0];
}

const inHunt = ({ wing }: Scout): boolean => wing?.phase === 'hunt' || wing?.phase === 'down';

/**
 * `scouts` with those that got too close to each other a little further apart
 * (#2906), so several after one quarry come round it and are never one body.
 * The same list when none are.
 */
export function scoutsApart(
	scouts: readonly Scout[],
	w: ScoutWorld,
	dtMs: number,
	fallen?: (building: number) => boolean,
	/** The one the Regis is in (#3916), which nobody shoves along. */
	held?: number
): readonly Scout[] {
	const { give } = SCOUT.apart;
	const by = scouts.map(() => ({ x: 0, z: 0 }));
	let any = false;
	scouts.forEach((a, i) => {
		// One after a jet (#4364) keeps clear of the rest by itself.
		if (!scoutUp(a) || a.flight?.sky || inHunt(a) || buried(a)) return;
		for (let j = i + 1; j < scouts.length; j++) {
			const b = scouts[j]!;
			const d = apart(a.position, b.position);
			const least = keptApart(a, b);
			if (!scoutUp(b) || b.flight?.sky || inHunt(b) || buried(b) || d >= least) continue;
			if (indoors(a) || indoors(b)) continue;
			// One clear over the other (#3301).
			const lower = a.position.y < b.position.y ? a : b;
			const tall = lower.trooper ? TROOPER_SIZE.y : SCOUT.size.y;
			if (Math.abs(a.position.y - b.position.y) >= tall) continue;
			any = true;
			// On one spot, each goes its own way.
			const turn = a.id * 2.4;
			const [x, z] =
				d > 1e-6
					? [(a.position.x - b.position.x) / d, (a.position.z - b.position.z) / d]
					: [Math.sin(turn), Math.cos(turn)];
			const [mine, theirs] = apartSplit(a, b, held);
			const [p, q] = [(least - d) * mine, (least - d) * theirs];
			by[i] = { x: by[i]!.x + x * p, z: by[i]!.z + z * p };
			by[j] = { x: by[j]!.x - x * q, z: by[j]!.z - z * q };
		}
	});
	if (!any) return scouts;
	const scoutSky = skyOf(w.layout, w.world, fallen);
	return scouts.map((s, k) => {
		const { x, z } = by[k]!;
		const d = Math.hypot(x, z);
		if (d < 1e-9) return s;
		const f = Math.min(1, (give * dtMs) / 1000 / d);
		const to = { x: s.position.x + x * f, z: s.position.z + z * f };
		const sky = s.trooper
			? skyOf(w.layout, w.world, fallen, TROOPER_GROUND.body, TROOPER_GROUND)
			: scoutSky;
		// In the air (#3301), not into what is beside it.
		if (s.flight?.phase === 'air')
			// Nor out from over where it has let go to drop (#3421).
			return s.flight.drops || sky.over(s.position, to) > s.position.y
				? s
				: { ...s, position: { ...to, y: s.position.y } };
		// A Soldier goes between cars, where a Scout goes over them.
		const street = s.kind === 'soldier' ? soldierGround(w.layout, w.world, fallen) : sky.ground;
		const floor = (s.roof === undefined ? null : sky.roof(s.roof)) ?? street;
		const spot = stepOn(floor, s.position, to, (give * dtMs) / 1000);
		return { ...s, position: { ...spot, y: s.position.y } };
	});
}

/**
 * `mind` with the plants others are `minded` with as good as seen to by itself (#3228):
 * it has no call to go to one, and if it was on its way it goes elsewhere.
 */
function minding(
	rounds: readonly Place[],
	mind: ScoutMind,
	minded: readonly number[],
	here: Spot,
	picks?: ScoutPicks
): ScoutMind {
	const seen = (k: number) => minded.includes(rounds[k]?.plant ?? -1);
	const been = mind.been.map((t, k) => (seen(k) ? mind.ms : t));
	return seen(mind.next)
		? {
				...mind,
				been,
				next: longestLeft(rounds, been, mind.ms, here, picks),
				dwellMs: 0,
				thinkMs: 0
			}
		: { ...mind, been };
}

/**
 * The plants of `places` that others of `scouts` are seeing to, as number `k` has
 * it (#3228): each one another is at or on its way to, unless it is nearer to it itself.
 */
export function mindedBy(scouts: readonly Scout[], k: number, places: ScoutPlaces): number[] {
	const bound = (s: Scout) =>
		scoutUp(s) && s.alert.state === 'unaware' ? places.rounds[s.mind.next] : undefined;
	const me = scouts[k]!;
	const mine = bound(me);
	return scouts.flatMap((s, i) => {
		// A guard of the hive's (#4365) has rounds of its own, and sees to none of the town's.
		const p = i === k || s.hive ? undefined : bound(s);
		if (p?.plant === undefined) return [];
		if (p !== mine) return [p.plant];
		const by = apart(s.position, p) - apart(me.position, p);
		// One bent over it already stays; else the nearer goes, and of two as near, the first.
		const theirs = !!s.mind.tends || (!me.mind.tends && (by < 0 || (by === 0 && i < k)));
		return theirs ? [p.plant] : [];
	});
}

/** `mind` with its eyes up off the plant. */
function untending(mind: ScoutMind): ScoutMind {
	if (!mind.tends) return mind;
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = { ...mind };
	delete out.tends;
	return out;
}

/** `mind` with its searching eye put away (#3237). */
function unpeeked(mind: ScoutMind): ScoutMind {
	if (mind.peek === undefined) return mind;
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = { ...mind };
	delete out.peek;
	return out;
}

/** The house `mind`'s place on its search is a side of, if there is an inside to peek into still. */
function peekable(
	w: ScoutWorld,
	{ place }: ScoutMind,
	fallen?: (building: number) => boolean
): number | undefined {
	const id = w.peek && place !== null ? w.places.hiding[place]?.building : undefined;
	if (id === undefined || fallen?.(id)) return undefined;
	return w.peek!.inside(id).floors.length ? id : undefined;
}

/** `mind` with its search over, whatever it had looked in forgotten. */
function unsearched(mind: ScoutMind): ScoutMind {
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = {
		...mind,
		looked: [],
		place: null
	};
	delete out.search;
	delete out.peek;
	return out;
}

/** `mind` with the engine it felt forgotten. */
function unfelt(mind: ScoutMind): ScoutMind {
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = { ...mind };
	delete out.felt;
	return out;
}

/** How far off straight ahead it looks, `ms` into looking about. */
const sweeping = (ms: number) =>
	SCOUT.sweep.wide * Math.sin((ms / SCOUT.sweep.everyMs) * 2 * Math.PI);

/** The searching eye `s` has out, and what it shines into (#3237); null while it has none. */
export function peekLight(s: Scout, w: ScoutWorld): PeekLight | null {
	const { peek: building } = s.mind;
	if (building === undefined || !w.peek || !scoutUp(s) || w.world.fallen?.has(building))
		return null;
	const { x, y, z } = s.position;
	return {
		building,
		inside: w.peek.inside(building),
		eye: { x, y: y + SCOUT.eye, z },
		yaw: s.heading,
		blocked: (from, to) => !clearLine(w.sight, from, to)
	};
}

/** Whether there is a Scout in the town: `?scout=off` for none. A `sim` switch: it changes who can hurt you. */
export function pickScout(search: string): boolean {
	return new URLSearchParams(search).get('scout')?.trim().toLowerCase() !== 'off';
}

/** Whether a Scout ahead of a fast quarry starts its claw early (#4574): `?leadclaw=off` for today's claw. A `sim` switch: it changes when a Scout swings. */
export function pickLeadClaw(search: string): boolean {
	return new URLSearchParams(search).get('leadclaw')?.trim().toLowerCase() !== 'off';
}
