/**
 * The Alpha Fighter in the air (#4473, "Alpha and hives"; the first half of #4363):
 * the jet in the hangar (./alphaHangar), once it is repaired, as a fighter and no
 * more: it has no other form yet.
 *
 * It rolls out of its hangar by itself and stands before the doorway. The throttle
 * opened, it lifts straight up on the thruster under its body (Canon.md: "a thruster
 * for vertical flight under the body") till it is over the roofs, and flies. Near its
 * hangar, low and slow, a hold of the Use brings it down before the doorway and back
 * into its stall. Anywhere else it lands on its wheels, and where there is no room to
 * roll it lifts straight up again.
 *
 * David (#4363): the climb fades out as you get high, never a ceiling; too far out you
 * are told to come back, and ten seconds later you are MIA; shot down, you bail out on
 * foot and the jet is in the hangar one repair stage down.
 *
 * Here are its numbers, its record and its plain sums; what a run does with it is
 * ./alphaFlightStep's. Engine-free. Every other number is Scout's pick or the builder's
 * guess (taste:pacing), not yet seen by David.
 */
import type { Shape } from '../collision/proxy';
import type { Vec3 } from '../math';

export const ALPHA_FLIGHT = {
	/** How near its side (m) a pilot gets in from. */
	board: 2.5,
	/** Rolling out of its stall and back in (m/s, m/s^2). */
	roll: { speed: 6, accel: 3 },
	/** It stops this far before the doorway (m): its tail clear of the roof, its nose inside the apron. */
	stands: 6,
	/** Straight up: how fast (m/s), how quickly it gets there, and how far over the highest thing near it goes (m). */
	lift: { speed: 18, accel: 14, over: 8, near: 220, turn: 50 },
	/** Over the roofs it gathers speed level (m/s^2), and is flying at this (m/s). */
	away: { accel: 26, flies: 85 },
	/** Its wings and its thruster carry it from this speed on (m/s): under the flight model's 40 floor, so it never falls out of the sky. */
	liftSpeed: 38,
	/** ...and on its side or on its back it sinks no faster than this (m/s). */
	sinks: 12,
	/** The climb begins to fade at the first height (m), and is gone by the second, which it only ever nears. */
	climb: [350, 750],
	/** How soon its nose comes round to the way it is really going as the climb fades (s). */
	levels: 1.4,
	/** Too far from the middle of town (m), and how long there is to turn back (ms). */
	far: 2500,
	backMs: 10_000,
	/** A tank, in seconds at cruising throttle: about a wave. The burner drinks this many times as fast. */
	tank: 180,
	burner: 2.5,
	/** In its stall an empty tank fills in this long, and a battered hull mends (s). */
	fills: 12,
	/** A canister's worth of Protoculture (./cellTuning `cell`) is this much of the tank (s). */
	cell: 30,
	/** How near Protoculture on the ground comes to it from (m, on plan and up). */
	gathers: 14,
	/** Near enough to its hangar to be offered a landing: on plan (m), up (m), and how slow (m/s). */
	land: { near: 170, high: 110, slow: 100 },
	/** The way down: how fast across (m/s), how hard it turns that (m/s^2), and how fast down (m/s). */
	down: { across: 36, accel: 30, sink: 9, soft: 2.5 },
	/** A stick past this takes it back. */
	takes: 0.25,
	/** What it takes before it is lost, in pilots: a Scout's claw is a third of one. As it is found: better shields take more (./alphaPile). */
	hull: 3,
	/** Flying into something: no harm under this speed into it (m/s), one pilot's worth for each so much more, and no more for so long (ms). */
	crash: { from: 14, each: 45, gapMs: 700 },
	/** What the repair stage it comes down with costs (scrap). */
	downPrice: 10,
	/** Bailed out: from no higher than this over the ground (m), how fast down (m/s), and how long nothing more hurts them (ms). */
	bail: { high: 45, sink: 9, safeMs: 6500 },
	/** The Invid feel it from here (m): the whole map (Canon.md: a transforming fighter, from kilometres away). */
	felt: 6000,
	/** Its gun, as it is found (./alphaPile): a round's worth on an Invid, and how wide of one the help still has it hit (degrees). */
	gun: { damage: 1, assistDeg: 2.5, range: 600 },
	/** Its salvo. */
	salvo: {
		damage: 7,
		blast: { full: 6, reach: 10 },
		cone: 24,
		share: 50,
		lockRange: 420,
		reloadMs: 4000,
		fuse: 4,
		// As many as 24 of them (./alphaPile): no slower out than they were.
		rippleMs: 45,
		// It fires from nearer than the VF-1 (#4532).
		weaveNear: 180,
		meets: 8,
		dodges: 80
	}
} as const;
export type AlphaFlightTuning = typeof ALPHA_FLIGHT;

/** Its body (m, from the pivot, 2.55 over its wheels' tyres): ten metres long, 7.7 across. */
export const ALPHA_SHAPE: Shape = [
	{ at: { x: 0, y: -1.1, z: 4 }, radius: 1 },
	{ at: { x: 0, y: -1, z: 1.6 }, radius: 1.4 },
	{ at: { x: 0, y: -0.9, z: -1.2 }, radius: 1.5 },
	{ at: { x: 0, y: -0.9, z: -3.7 }, radius: 1.5 },
	...[-1, 1].flatMap((s) => [
		{ at: { x: s * 1.1, y: 0.5, z: -3.9 }, radius: 0.7 },
		{ at: { x: s * 3, y: -0.95, z: -3.3 }, radius: 0.8 }
	])
];

/**
 * What it is doing. `stall`: in its hangar, engines off. `out`: rolling out by itself.
 * `wheels`: on its gear, the pilot's. `lift`: straight up, and away over the roofs.
 * `fly`. `land`: coming down before the doorway, the Use held. `in`: rolling back in.
 * `bail`: lost, its pilot on their way to the ground.
 */
export type AlphaPhase = 'stall' | 'out' | 'wheels' | 'lift' | 'fly' | 'land' | 'in' | 'bail';

export interface AlphaFlight {
	readonly phase: AlphaPhase;
	/** How fast it goes up (`lift`), and the velocity it is brought in at (`land`), m/s. */
	readonly up?: number;
	readonly drift?: Vec3;
	/** How high it goes before it turns to the next thing (`lift`, `land`), m. */
	readonly over?: number;
	/** On its wheels: there is room, and it is rolling for the air. */
	readonly runs?: true;
	/** How long it has been too far out (ms). Absent: it is not. */
	readonly outMs?: number;
	/** The run's clock (ms) as it last flew into something. */
	readonly struckAt?: number;
	/** What happened to it that the end of this step is to tell, and where it was lost. */
	readonly news?: 'hurt' | 'lost';
	readonly lostAt?: Vec3;
}

/** What it did this step, and where. */
export interface AlphaFlightTold {
	readonly at: Vec3;
	/** It lit its engines, its pilot just in. */
	readonly started?: true;
	/** It left the ground, or came down on it. */
	readonly lifted?: true;
	readonly landed?: true;
	/** It is back in its stall. */
	readonly home?: true;
	/** It took a blow. */
	readonly hurt?: true;
	/** It is lost, its pilot out of it. */
	readonly lost?: true;
	/** It ran dry. */
	readonly dry?: true;
}
