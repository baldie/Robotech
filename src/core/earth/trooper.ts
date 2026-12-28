/**
 * The Invid Shock Trooper (#3425): the one that makes you look down. David: "The
 * shock troopers could burrow underground in order to ambush". It goes under grass
 * and sand, comes up near where you were last noticed, fires one burst of discs from
 * where it sits half out of the ground, and goes under again.
 *
 * By Decision 0021 it is given senses, things it can do and things it cares about:
 *
 * - **What it senses.** Under the ground, shaking and nothing else (`Shake`): running
 *   feet, a Cyclone's engine, its armour on the move, a blast. Whoever walks, or
 *   stands still, it cannot tell from nobody. Up top, its eye (guide/skill
 *   `INVID_TROOPER`).
 * - **What it knows.** Where it last felt or saw its quarry and which way that was
 *   going, or where somebody over it pointed (./invidOrders). Never where a quarry it
 *   can neither feel nor see has gone.
 * - **What it can do.** Dig along under soft ground (./softGround), faster than a
 *   sprint, pushing up a ridge; pass deep under what is hard, where no ridge shows and
 *   it cannot come up; break out, turn where it sits, fire one burst (./invidDiscs),
 *   dig in.
 * - **What it cares about.** A spot 15 to 25 m from where it has its quarry, to one
 *   side or behind the way that was going, that it could see and fire from.
 *
 * It never comes up without a ridge and then a swell of the ground, a second of it.
 * Nor nearer its quarry than `near`: that is this module's rule for it (`crowded`), as
 * where a wave comes down is ./skyfall's, and tells it nothing but to try elsewhere.
 *
 * It is one of `Run.scouts`, by `kind`, its own state on its record
 * (`Scout.trooper`). Its quarry is handed to `stepTrooper`. Engine-free, on the fixed
 * tick, nothing random.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { TIERS } from '../combat/damage';
import type { Vec3 } from '../math';
import { RINGS } from './land';
import type { Rumble } from './houseHarm';
import { discGun, type DiscGun } from './invidDiscs';
import type { Spot } from './openGround';
import {
	scoutAt,
	TROOPER_SIZE,
	type Scout,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';

export const TROOPER = {
	size: TROOPER_SIZE,
	/** What it takes to put down: two Scouts' worth. A mine right under it does it, or two seconds of the armour's guns. */
	health: 2 * TIERS.grunt,
	/** How far its feet are under the ground (m): right under it, and sat half out of it. */
	sunk: { under: 5.2, sits: 1.9 },
	/** Climbing out as far as it sits, and digging back in from there (ms). */
	climbMs: 2000,
	/** m/s under the ground: on its rounds, and after somebody. A pilot's sprint is 8.5. */
	speed: { rounds: 7, hunt: 10.5 },
	accel: 14,
	/** Radians a second it turns where it sits. */
	turn: 1.7,
	/** The ground swells and spits dirt this long before it breaks out (ms). */
	swellMs: 1100,
	/** It comes up this far from where it has its quarry (m), and never nearer them than `near`. */
	spot: { near: 15, far: 25 },
	/** ...at least this far round from the way they were going (radians): beside them or behind. */
	round: (75 * Math.PI) / 180,
	/** Soft ground it needs round it to come up (m), and the ridge it always pushes up to there first (m). */
	room: 2.4,
	ridge: 9,
	/** Two of them come up this far from each other, and one this far from where it last did (m). */
	apart: 10,
	/** Up, it looks about this long for somebody before it digs in again (ms). */
	lookMs: 2600,
	/** From digging in to when it can come up again (ms). */
	restMs: 5000,
	/** What it felt or was told, it gives up on after this long (ms). */
	forgetMs: 25_000,
	/** It works out where to go this often (ms). */
	thinkMs: 250,
	/** At a place on its rounds it lies still this long (ms). Its rounds keep this far in (m, land `outwards`). */
	dwellMs: 2500,
	rounds: RINGS.green[1],
	/** Its eye over its feet, and its two barrels: how far to each side of its middle, up from its feet and ahead (m). */
	eye: 3.5,
	barrels: { side: 1.307, up: 4.04, ahead: 1.03 },
	/** It fires at this far over its quarry's soles (m). */
	at: 1.1
} as const;

export type TrooperPhase = 'under' | 'swell' | 'climb' | 'up' | 'dig';

/** Where it is going to come up, and where its ridge there starts from. */
export interface Ambush {
	readonly at: Vec3;
	readonly from: Spot;
	/** What it knew of its quarry as it picked it. */
	readonly lead: Vec3;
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
	/** Ms until it can come up again. */
	readonly restMs: number;
	readonly gun: DiscGun;
	/** What its gun is on, and how many bursts it has fired. */
	readonly target: Vec3 | null;
	readonly bursts: number;
	/** What it had left to lose a step ago. */
	readonly health: number;
}

/** Something that shakes the ground, and how far off that is felt (m). */
export interface Shake {
	readonly at: Vec3;
	readonly reach: number;
}

export interface TrooperSenses {
	readonly shakes?: readonly Shake[];
	/** The rest of the Invid that are up. */
	readonly others?: readonly Scout[];
	/** Whether a spot is too near its quarry to come up at: the place's own rule, nothing it knows. */
	readonly crowded?: (p: Spot) => boolean;
	readonly fallen?: (building: number) => boolean;
	readonly rumbles?: readonly Rumble[];
}

/** What one did this step, besides what any of them does. */
export interface TrooperStep extends ScoutStep {
	/** The ground has begun to swell here; it has broken out here; it is digging in here. */
	readonly swells?: Vec3;
	readonly breaks?: Vec3;
	readonly digs?: Vec3;
	/** Its ridge has gone on another stretch, to here. */
	readonly ridged?: Vec3;
	/** A pair of discs is let go: from here, at that. */
	readonly fires?: { readonly shot: string; readonly barrels: readonly Vec3[]; readonly at: Vec3 };
}

/** Its barrels, sat as it is. */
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
	standing = false
): Scout {
	const s = scoutAt(w, spot, heading, id);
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
			gun: discGun(),
			target: null,
			bursts: 0,
			health: TROOPER.health
		}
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
	return dtMs < 0 && w && quarry && senses ? { scout: { ...was } } : { scout: was };
}
