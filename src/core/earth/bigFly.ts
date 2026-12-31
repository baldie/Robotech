/**
 * How a Soldier (./soldier) and an Enforcer (./enforcer) fly (#4163): off the ground
 * they walk, over what they would walk round, and down onto the ground again, by
 * ./scoutFly's own flight and rules.
 *
 * By Decision 0021 it is an ability and what it costs, and no rule for when to use it:
 *
 * - **What it can do.** Take off where it stands, go straight over whatever is between, and
 *   land on open ground it can stand on. Neither lands on a roof.
 * - **What that costs.** It stops, and its ball of thrust swells, before its feet leave the
 *   ground. In the air it neither fires nor gives an order. Once down it has to rest.
 * - **How it chooses** (`hopTo`). It reckons how soon it would be where it is already going by
 *   walking, and by flying some of the way, and takes the sooner.
 *
 * With a place somebody is, or was, it flies only nearer to that; learning of one as its ball
 * swells, it stays down if it was off somewhere else.
 *
 * Where nobody lands, a rule of this module's and nothing they know: on top of a player, as a
 * wave out of the sky does not (./skyfall). Nor on each other, by where the rest are.
 *
 * Engine-free, nothing random, on the fixed tick. Taste call (taste:pacing): every number is
 * a guess, not yet seen by David.
 */
import { clamp } from '../math';
import type { Spot } from './openGround';
import { SCOUT, type Scout, type ScoutStep } from './scout';
import {
	dropOn,
	flightMs,
	flyOn,
	roomAt,
	type FlyTuning,
	type Landing,
	type Sky,
	type Taken
} from './scoutFly';

export interface Wings extends FlyTuning {
	/** Its ball swells this long before its feet leave the ground, and goes out this long after they are down (ms). */
	readonly swellMs: number;
	readonly outMs: number;
	/** From landing until it can take off again (ms). */
	readonly restMs: number;
	/** The furthest one flight goes, and the least worth the trouble (m). */
	readonly maxHop: number;
	readonly minHop: number;
	/** What a flight is worth to it besides the time it takes, as so many seconds. */
	readonly dear: number;
	/** It lands no nearer to a player than this (m). */
	readonly room: number;
}

/** They fly as they stand, and are never seen to let go and drop. */
const UPRIGHT = { feet: 2.5, legsMs: 1200, letGo: 0, fall: 20 } as const;

export const SOLDIER_WINGS: Wings = {
	...UPRIGHT,
	speed: 8,
	climb: 5,
	sink: 4,
	accel: 8,
	clear: 1.2,
	longestMs: 22_000,
	swellMs: 700,
	outMs: 400,
	restMs: 20_000,
	maxHop: 80,
	minHop: 24,
	dear: 3,
	room: 5
};

export const ENFORCER_WINGS: Wings = {
	...UPRIGHT,
	speed: 9,
	climb: 4,
	sink: 3.5,
	accel: 4,
	clear: 1.5,
	longestMs: 28_000,
	swellMs: 1400,
	outMs: 700,
	restMs: 30_000,
	maxHop: 95,
	minHop: 30,
	dear: 4,
	room: 8
};

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

/** Where the players are, by `room` (m), and `others` of the Invid, now and as they land. */
export function keptOff(
	players: readonly Scout['position'][],
	room: number,
	others: readonly Scout[] = []
): Taken[] {
	const by = SCOUT.apart.least + 0.4;
	return [
		...players.map((p) => ({ ...p, by: room })),
		...others.flatMap((s) => [
			{ ...s.position, by },
			...(s.flight ? [{ ...s.flight.to, y: s.position.y, by }] : [])
		])
	];
}

/** Whether going to `to` from `here` is no way off from `lead`, where it has its quarry. */
const nears = (here: Spot, to: Spot, lead: Spot | null) =>
	!lead || apart(to, lead) < apart(here, lead);

/** Where it is going, and how it would get there on its feet. */
export interface Going {
	readonly here: Scout['position'];
	readonly goal: Spot;
	/** The way it would walk there (m), and how fast (m/s). */
	readonly walk: number;
	readonly pace: number;
	/** Where it has its quarry, if anywhere. */
	readonly lead: Spot | null;
	readonly taken: readonly Taken[];
}

/** The first of `spots` that gets it to `goal` sooner than its feet do, or null: it walks. */
export function hopTo(
	sky: Sky,
	{ here, goal, walk, pace, lead, taken }: Going,
	spots: Iterable<Spot>,
	t: Wings
): Landing | null {
	const fixed = (t.swellMs + t.outMs) / 1000 + t.dear;
	// No flight is sooner than flat out and level.
	if (walk / pace <= fixed + t.minHop / t.speed) return null;
	for (const p of spots) {
		const to = roomAt(sky, p, taken);
		if (!to) continue;
		const far = apart(here, to);
		if (far < t.minHop || far > t.maxHop + 10 || !nears(here, to, lead)) continue;
		const ms = flightMs(sky, here, to, t);
		if (ms > t.longestMs) continue;
		// The rest of the way on its feet, going round as much as it would have.
		const round = Math.max(1, walk / Math.max(1, apart(here, goal)));
		if (fixed + ms / 1000 + (apart(to, goal) * round) / pace < walk / pace) return to;
	}
	return null;
}

/** `s` with nothing of its flight on it. */
export function unflown(s: Scout): Scout {
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.flight;
	delete out.flyMs;
	return out;
}

/** `s`, on its feet, with `ms` left to rest before it flies again; or, `to`, its ball beginning to swell. */
export function onFeet(s: Scout, ms: number, to: Landing | null = null): Scout {
	const out = unflown(s);
	if (to) return { ...out, speed: 0, flight: { phase: 'swell', ms: 0, to, vy: 0, legs: 0 } };
	return ms > 0 ? { ...out, flyMs: ms } : out;
}

/**
 * One step of `was`, whose `flight` is under way: swelling, in the air, or just down. It turns
 * to where it is going at `turn` (radians a second). `landed`: its feet came down in this step.
 */
export function aloft(
	sky: Sky,
	was: Scout,
	taken: readonly Taken[],
	dtMs: number,
	t: Wings,
	turn: number,
	lead: Spot | null
): { readonly scout: Scout; readonly landed?: ScoutStep['landed'] } {
	const flight = was.flight!;
	const { position: here } = was;
	const most = (turn * dtMs) / 1000;
	const { to } = flight;
	const off = Math.atan2(to.x - here.x, to.z - here.z) - was.heading;
	const turns = flight.phase !== 'out' && apart(to, here) > 1;
	const heading = turns ? wrap(was.heading + clamp(wrap(off), -most, most)) : was.heading;
	const still = { ...unflown(was), heading, speed: 0 };
	if (flight.phase === 'air') {
		const { down, hit, ...air } = flyOn(sky, { ...was, heading, flight }, taken, dtMs, false, t);
		const now: Scout = { ...still, ...air, flight: { ...air.flight, legs: 0 } };
		if (!down) return { scout: now };
		return {
			scout: { ...now, speed: 0, flyMs: t.restMs },
			landed: { at: air.position, speed: hit }
		};
	}
	const ms = flight.ms + dtMs;
	if (flight.phase === 'out') {
		const rest = (was.flyMs ?? 0) - dtMs;
		const rests = rest > 0 ? { flyMs: rest } : {};
		return {
			scout: { ...still, ...rests, ...(ms < t.outMs ? { flight: { ...flight, ms } } : {}) }
		};
	}
	const stays = !nears(here, to, lead);
	if (ms < t.swellMs && !stays) return { scout: { ...still, flight: { ...flight, ms } } };
	// It leaves the ground only for somewhere still in reach.
	const goes = !stays && flightMs(sky, here, to, t) <= t.longestMs;
	return { scout: { ...still, flight: { ...flight, phase: goes ? 'air' : 'out', ms: 0 } } };
}

/** `still`, killed in the air as `was` or falling since, a step further down. */
export function falling(
	sky: Sky,
	was: Scout,
	still: Scout,
	dtMs: number
): { readonly scout: Scout; readonly landed?: ScoutStep['landed'] } {
	const fell = dropOn(sky, was.position, was.drop ?? 0, dtMs);
	const scout: Scout = {
		...still,
		position: fell.position,
		drop: fell.drop,
		...(fell.down && fell.roof !== undefined ? { roof: fell.roof } : {})
	};
	return { scout, ...(fell.down ? { landed: { at: fell.position, speed: fell.hit } } : {}) };
}
