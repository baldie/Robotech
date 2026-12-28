/**
 * The Invid Enforcer (#3426): a slow giant. Everything else on Earth is beaten by getting
 * behind something; this shoots the something. David: "It's less about the number of
 * beams and more about the damage done. Their beams have a slow wind up and should shake
 * the ground if you're near where a beam hits. Enforcers also shake the ground as it
 * walks."
 *
 * By Decision 0021 it is given senses, things it can do and things it cares about:
 *
 * - **What it senses.** Protoculture at work (./feel), as a Scout does, from right across
 *   the town, and an eye 7.5 m up that sees over the low roofs (guide/skill
 *   `INVID_ENFORCER`).
 * - **What it knows.** Where it last saw or felt its quarry, or where somebody over it
 *   pointed (./invidOrders). Never where a quarry it can neither see nor feel is.
 * - **What it can do.** Walk down the middle of the roads (./enforcerWay), turn on the
 *   spot, slower than any of them, and stop. Light the three rounds in each shoulder gun,
 *   one after another, and let them all go as one thick beam (./enforcerBeam) that goes
 *   through a house. Pulse small discs (./invidDiscs) from under its chin.
 * - **What it cares about.** Wrecking whatever is where it has its quarry, from the first
 *   spot on a road its beam gets there from. It gives a place it sees nothing more of so
 *   many beams, and goes back to its rounds. It neither chases, searches nor hides.
 *
 * It turns after its quarry only till the first round is lit. From then until the beam
 * has cooled it stands and faces that way, whatever anybody does: time to get out from in
 * front, and round behind.
 *
 * It is one of `Run.scouts`, by `kind`, its own state on its record (`Scout.enforcer`).
 * Its quarry is handed to `stepEnforcer`. Engine-free, on the fixed tick, nothing random.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { TIERS } from '../combat/damage';
import type { Vec3 } from '../math';
import { ENFORCER_SIZE, outOf } from './enforcerBody';
import type { BeamLine } from './enforcerBeam';
import type { Pulse } from './feel';
import { discGun, type DiscGun } from './invidDiscs';
import type { Spot } from './openGround';
import { scoutAt, type Scout, type ScoutQuarry, type ScoutStep, type ScoutWorld } from './scout';

export const ENFORCER = {
	size: ENFORCER_SIZE,
	/** What it takes to put down, and what that is worth to the score: as much as the toughest there is. */
	health: TIERS.leader,
	/** Its eye over its feet (m). */
	eye: 7.5,
	/** m/s, and up to it and to a stand (m/s²). Out on the bare sand it steps out. A pilot's walk is 3.2. */
	walk: 2.4,
	sand: 4.5,
	accel: 1.2,
	brake: 2,
	/** Radians a second it turns on the spot; it walks only when it faces nearly the way it goes (radians). */
	turn: 0.5,
	true: 0.35,
	/** m/s up or down over what it treads on. */
	climb: 2,
	/** A footfall every this many metres; turning on the spot, every this many radians. */
	stride: 2.2,
	pivot: 0.35,
	/** It works out its way this often (ms), and where to fire from this often at the most. */
	thinkMs: 500,
	standMs: 1500,
	/** At a place on its rounds inside this (m), where it stands and looks about this long (ms). */
	there: 1.5,
	dwellMs: 3500,
	/** Getting nowhere for this long (ms), it goes somewhere else. */
	stuckMs: 5000,
	/**
	 * Its shoulder guns: at a place this far off, near and far (m). Each of the three
	 * lights takes `lightMs`, and it turns with its quarry through the first alone; the
	 * beam lasts `beamMs`; it stands `coolMs` more; and is not at it again for `restMs`.
	 */
	beam: { near: 13, far: 75, lights: 3, lightMs: 700, beamMs: 2200, coolMs: 1300, restMs: 2000 },
	/** Where the two of them meet, from its middle on the ground (m), and how far over its quarry's soles it aims (m). */
	muzzle: { x: 0, y: 7.5, z: 3 },
	at: 1.1,
	/** Facing it this nearly (radians), it begins. */
	aim: 0.04,
	/** Beams it gives a place where it has seen and felt nothing since. */
	tries: 2,
	/** What its beam takes off one of its own in a second, and how often it can hurt its quarry (ms). */
	burns: 24,
	everyMs: 700,
	/** Its chin guns: at somebody it sees this near (m), but not right under it; from there, and then a rest (ms). */
	chin: { near: 4.5, reach: 13, barrels: { side: 0.28, up: 6.7, ahead: 0.95 }, restMs: 1600 }
} as const;

/** The wind-up, whole (ms). */
export const LIGHTS_MS = ENFORCER.beam.lights * ENFORCER.beam.lightMs;

export type EnforcerPhase = 'walk' | 'lights' | 'beam' | 'cool';

/** What is an Enforcer's own. */
export interface EnforcerMind {
	readonly phase: EnforcerPhase;
	/** Ms into it. */
	readonly ms: number;
	/** What it is about to fire at, or is firing at: where it had its quarry. */
	readonly aim: Vec3 | null;
	readonly line: BeamLine | null;
	/** Ms until its shoulder guns, and its chin's, can go again. */
	readonly restMs: number;
	readonly chinMs: number;
	/** Beams given to a place it has seen and felt nothing of since. */
	readonly spent: number;
	/** Ms until its beam can hurt its quarry again. */
	readonly burntMs: number;
	readonly gun: DiscGun;
	readonly target: Vec3 | null;
	readonly bursts: number;
	/** Where it is walking to, by these corners. */
	readonly goal: Spot | null;
	readonly route: readonly Spot[];
	/** Where it had its quarry when it chose that; null on its rounds. */
	readonly after: Vec3 | null;
	/** Ms until it looks for a better spot to stand, and since it last got any nearer. */
	readonly standMs: number;
	readonly stuckMs: number;
	/** Footfalls so far, and a step ago. */
	readonly tread: number;
	readonly treadBefore: number;
}
export const FRESH: EnforcerMind = {
	phase: 'walk',
	ms: 0,
	aim: null,
	line: null,
	restMs: 0,
	chinMs: 0,
	spent: 0,
	burntMs: 0,
	gun: discGun(),
	target: null,
	bursts: 0,
	goal: null,
	route: [],
	after: null,
	standMs: 0,
	stuckMs: 0,
	tread: 0,
	treadBefore: 0
};

export interface EnforcerSenses {
	/** The protoculture at work. */
	readonly pulses?: readonly Pulse[];
	readonly fallen?: (building: number) => boolean;
}

/** What one did this step, besides what any of them does. */
export interface EnforcerStep extends ScoutStep {
	/** A round has come on in each gun: the first, the second or the third. */
	readonly lit?: 1 | 2 | 3;
	/** Its beam is on, this step; `begins`: from this step. */
	readonly sweeps?: BeamLine;
	readonly begins?: true;
	/** A pair of discs is let go from its chin: from here, at that. */
	readonly fires?: { readonly shot: string; readonly barrels: readonly Vec3[]; readonly at: Vec3 };
}

/** Where its beam comes from, as it stands. */
export const muzzleOf = (s: Pick<Scout, 'position' | 'heading'>): Vec3 => outOf(s, ENFORCER.muzzle);
/** ...and its discs. */
export const chinOf = (s: Pick<Scout, 'position' | 'heading'>): readonly Vec3[] => {
	const { side, up, ahead } = ENFORCER.chin.barrels;
	return [-side, side].map((x) => outOf(s, { x, y: up, z: ahead }));
};

/** How far the lights in its shoulder guns have come on, each 0 to 1. */
export function lightsOf({ phase, ms }: EnforcerMind): readonly [number, number, number] {
	void [phase, ms];
	return [0, 0, 0];
}

/** One stood at `spot`, on its rounds, knowing nothing. */
export function enforcerAt(w: ScoutWorld, spot: Spot, heading: number, id = 1): Scout {
	return {
		...scoutAt(w, spot, heading, id),
		kind: 'enforcer',
		enforcer: FRESH,
		health: { max: ENFORCER.health, left: ENFORCER.health }
	};
}

/** One fixed step of `was` in `w`, after `quarry` (null: nobody it could see). */
export function stepEnforcer(
	was: Scout,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	senses: EnforcerSenses = {}
): EnforcerStep {
	void [quarry, w, dtMs, senses];
	return { scout: was };
}
