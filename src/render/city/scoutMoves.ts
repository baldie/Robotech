// What an Invid Scout's body does (#2909), read off its core record and
// nothing else: searching, noticing and coming for you each look different
// from across a street. It decides nothing. Every number is a guess (taste:
// pacing, silhouettes), not yet seen by David.
import { isSmoking } from '../../core/combat/damage';
import { clawLift, SCOUT, scoutUp, type Scout } from '../../core/earth/scout';
import type { BodyMove, ScoutLegs } from './scoutLegs';
import type { ScoutModel } from './scoutModel';

/** What it is at: on its rounds, stopped short at something, looking for it, or after you. */
export const MOODS = ['rounds', 'notice', 'search', 'chase'] as const;
export type Mood = (typeof MOODS)[number];

/** Its mood, by what it knows (core/earth/scout `stepScout`, where the same things stop it and send it). */
export function moodOf({ alert, mind }: Scout): Mood {
	if (alert.state === 'spotted') return 'chase';
	// An engine it feels stops it only as it starts; anything else, for as long as it sees it.
	const engine = mind.felt?.quietMs === 0 ? mind.felt : null;
	if (engine ? alert.state === 'heard' && engine.ms < SCOUT.startle.ms : alert.sees)
		return 'notice';
	return alert.state === 'heard' ? 'search' : 'rounds';
}

/** How it carries itself in a mood. Radians and metres, from how the model stands. */
interface Carriage {
	readonly up: number;
	readonly pitch: number;
	/** Both arms: swung ahead, and raised; the claws lifted; the thumbs opened. */
	readonly ahead: number;
	readonly raise: number;
	readonly claw: number;
	readonly thumb: number;
	/** The eye: how far it sweeps either side, and its light at the middle and the ends of that. */
	readonly sweep: number;
	readonly lit: number;
	readonly dim: number;
}

const CARRIAGE: Record<Mood, Carriage> = {
	// Easy, claws hanging, the eye idling.
	rounds: {
		up: -0.05,
		pitch: 0,
		ahead: 0,
		raise: 0,
		claw: 0,
		thumb: 0,
		sweep: 0.3,
		lit: 0.6,
		dim: 0.35
	},
	// Reared up and spread wide, dead still, the eye full on what it noticed.
	notice: {
		up: 0.12,
		pitch: -0.42,
		ahead: -0.25,
		raise: 0.6,
		claw: -0.35,
		thumb: -0.6,
		sweep: 0,
		lit: 1,
		dim: 1
	},
	// Down low, nose to the ground, claws out to the sides, the eye going from side to side.
	search: {
		up: -0.3,
		pitch: 0.24,
		ahead: -0.4,
		raise: 0.12,
		claw: -0.45,
		thumb: -0.15,
		sweep: 0.6,
		lit: 1,
		dim: 0.25
	},
	// Leant into it, both claws reaching out ahead.
	chase: {
		up: -0.18,
		pitch: 0.1,
		ahead: -0.75,
		raise: 0.1,
		claw: -0.95,
		thumb: -0.5,
		sweep: 0,
		lit: 1,
		dim: 1
	}
};
/** One sweep of the eye, side to side and back, ms. */
const SWEEP_MS = 1800;

/** What its body is still coming out of: eased by `followScout`, never read by the rules. */
export interface Motion {
	/** How far it is into each mood, 0 to 1. */
	readonly mood: Record<Mood, number>;
	/** Its health as its body feels it, catching up with what it is: the gap is the flinch. */
	health: number;
	/** How far up to speed it runs, and how hard it turns on the spot, 0 to 1. */
	run: number;
	pivot: number;
	/** Ms since it went down; 0 while it is up. */
	fallen: number;
}

/** `s` as it is, with nothing to come out of. One already down when first seen is long gone. */
export function settledOn(s: Scout): Motion {
	const mood = { rounds: 0, notice: 0, search: 0, chase: 0 };
	mood[moodOf(s)] = 1;
	return {
		mood,
		health: s.health.left,
		run: Math.min(1, s.speed / SCOUT.speed.chase),
		pivot: 0,
		fallen: scoutUp(s) ? 0 : FALL.goneMs
	};
}

/** How soon it takes on a mood, gets over a hit, and gets into its stride, ms. */
const EASE = { mood: 110, hit: 160, stride: 90 } as const;
/** Down: how long it takes to fall, then lies, then sinks into the ground, ms. */
export const FALL = { dropMs: 650, lieMs: 6000, goneMs: 8000 } as const;

/** Which way it turned in its last step, radians. */
const turned = (s: Scout) => {
	const by = s.heading - s.before.heading;
	return Math.atan2(Math.sin(by), Math.cos(by));
};
/** Radians in one step that is turning flat out (core's 60 Hz). */
const FLAT_OUT = SCOUT.turn / 60;

/** `m` `ms` on, after `s`. */
export function followScout(m: Motion, s: Scout, ms: number): void {
	if (!scoutUp(s)) {
		m.fallen = Math.min(FALL.goneMs, m.fallen + ms);
		m.health = s.health.left;
		return;
	}
	const by = (tau: number) => 1 - Math.exp(-ms / tau);
	const now = moodOf(s);
	for (const mood of MOODS) m.mood[mood] += ((mood === now ? 1 : 0) - m.mood[mood]) * by(EASE.mood);
	m.health += (s.health.left - m.health) * by(EASE.hit);
	m.run += (Math.min(1, s.speed / SCOUT.speed.chase) - m.run) * by(EASE.stride);
	m.pivot += (Math.min(1, Math.abs(turned(s)) / FLAT_OUT) - m.pivot) * by(EASE.stride);
}

/** A foot's way round one stride: down for this share of it. */
const DOWN = 0.36;
/** The furthest a foot goes ahead of or behind where it stands (m), and how high, walking and flat out. */
const STEP = { long: [0.4, 0.62], high: [0.22, 0.42] } as const;
/** Turning on the spot it treads this many times in a full circle, this high (m). */
const TREAD = { times: 6, high: 0.22 } as const;

const TURN = 2 * Math.PI;
const part = (v: number) => v - Math.floor(v);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => k * k * (3 - 2 * k);

/** Where a foot is, `at` (0 to 1) of the way round its stride: it comes down at 0. */
export function footAt(at: number, long: number, high: number): { ahead: number; up: number } {
	const p = part(at);
	if (p < DOWN) return { ahead: long * (1 - (2 * p) / DOWN), up: 0 };
	const k = (p - DOWN) / (1 - DOWN);
	return { ahead: long * (2 * smooth(k) - 1), up: high * Math.sin(Math.PI * k) };
}

/** Which claw a Scout strikes with: its own, always the same one. */
export const strikesWith = (s: Scout): 'L' | 'R' => (s.id % 2 ? 'L' : 'R');

/** How far through its reach a claw is: out as it comes down, then back to its side. */
export function clawOut(s: Scout): number {
	const { claw } = s;
	if (claw?.phase === 'swipe') return 1 - clawLift(claw);
	if (claw?.phase === 'rest') return 1 - smooth(Math.min(1, claw.ms / SCOUT.claw.restMs));
	return 0;
}

/**
 * Puts `model` the way `s` is, `alpha` of the way through its step. Its place in the
 * town is the caller's; true while there is anything of it left to see.
 */
export function moveScout(
	model: ScoutModel,
	legs: ScoutLegs,
	s: Scout,
	m: Motion,
	alpha: number
): boolean {
	if (m.fallen >= FALL.goneMs) return false;
	const c = { up: 0, pitch: 0, ahead: 0, raise: 0, claw: 0, thumb: 0, sweep: 0, lit: 0, dim: 0 };
	for (const mood of MOODS)
		for (const key of Object.keys(c) as (keyof Carriage)[])
			c[key] += CARRIAGE[mood][key] * m.mood[mood];

	// Its feet, by the ground it has covered: one comes down every `stride`, as it is heard to.
	const { position: a } = s.before;
	const back = Math.hypot(s.position.x - a.x, s.position.z - a.z) * (1 - alpha);
	const round = (s.walked - back) / (2 * SCOUT.stride);
	const walks = Math.min(1, m.run * 6);
	const long = mix(...STEP.long, m.run) * walks;
	const high = mix(...STEP.high, m.run) * walks;
	// Turning where it stands, it treads round.
	const treads = m.pivot * (1 - walks);
	const tread = (s.heading / TURN) * TREAD.times;
	const foot = (side: number) => {
		const step = footAt(round + side / 2, long, high);
		const lift = Math.max(0, Math.sin(TURN * (tread + side / 2)));
		return { ahead: step.ahead, up: step.up + TREAD.high * treads * lift };
	};
	/** Lowest with a foot under it, up between. */
	const bob = -Math.cos(2 * TURN * (round - DOWN / 2)) * mix(0.03, 0.08, m.run) * walks;
	const sway = Math.sin(TURN * round) * walks;

	// Its eye, and its whole front a little with it.
	const look = Math.sin((s.mind.ms / SWEEP_MS) * TURN);
	const eye = c.sweep * look;
	const light = mix(c.lit, c.dim, look * look);

	// Hurt: thrown back by a hit, and from half its health it hangs to one side and its eye fails.
	const flinch = Math.min(1, Math.max(0, (m.health - s.health.left) / 2));
	const hurt = isSmoking(s.health) ? 1 : 0;
	const flicker = hurt * (Math.sin(s.mind.ms / 37) * Math.sin(s.mind.ms / 91) > 0.35 ? 0.7 : 0);

	// Down: its legs go, it drops on its belly and rolls to one side, and its light goes out.
	const dropped = Math.min(1, m.fallen / FALL.dropMs);
	const fall = dropped * dropped;
	const sunk = Math.max(0, (m.fallen - FALL.lieMs) / (FALL.goneMs - FALL.lieMs));
	const up = 1 - fall;
	const side = strikesWith(s) === 'L' ? 1 : -1;

	const out = clawOut(s);
	const lift = clawLift(s.claw);
	const move: BodyMove = {
		up: (c.up + bob - 0.08 * hurt - 0.1 * flinch - 0.15 * out) * up - BELLY * fall,
		ahead: (0.35 * out - 0.3 * flinch - 0.15 * lift) * up,
		pitch: (c.pitch - 0.35 * flinch - 0.2 * lift + 0.2 * out) * up + 0.12 * fall,
		yaw: (0.25 * eye + side * (0.2 * lift - 0.3 * out)) * up,
		roll: (0.05 * sway + 0.14 * hurt * side) * up + 0.22 * side * fall
	};
	model.shift(0, move.up, move.ahead);
	model.root.position.y -= 1.5 * sunk;
	model.turn('Body', move.pitch, move.yaw, move.roll);
	model.turn('Eye', 0, eye * up);
	model.glow(mix(light, 0, flicker) * (1 - fall));

	for (const [leg, late] of [
		['L', 0],
		['R', 1]
	] as const) {
		const { ahead, up: high } = foot(late);
		const t = legs.reach(leg, move, ahead * up, high * up);
		model.turn(`Thigh.${leg}`, mix(t.thigh, SLACK.thigh, fall), 0, mix(t.out, SLACK.out, fall));
		model.turn(`Knee.${leg}`, 0);
		model.turn(`Shin.${leg}`, mix(t.shin, SLACK.shin, fall));
		model.turn(`Foot.${leg}`, mix(t.foot, SLACK.foot, fall));
		// The arm on that side: with the stride, up to strike, and down across its front.
		const strikes = strikesWith(s) === leg;
		const [l, o] = strikes ? [lift, out] : [0.35 * lift, 0];
		const swing = 0.12 * sway * (leg === 'L' ? 1 : -1);
		const free = Math.max(0, 1 - l - o) * up;
		model.turn(
			`Arm.${leg}`,
			0,
			(c.ahead + swing) * free - 0.45 * l - 1.15 * o,
			c.raise * free + 0.75 * l - 0.15 * o - 0.3 * fall
		);
		model.turn(`Claw.${leg}`, (c.claw - 0.4 * flinch) * free - 1.9 * l - 0.75 * o - 0.7 * fall);
		model.turn(`Thumb.${leg}`, (c.thumb - 0.5 * flinch) * free - 0.8 * l);
	}
	return true;
}

/** How far down its body goes to lie on the ground, m. */
const BELLY = 1.25;
/** Its legs once they no longer hold it: trailing behind, flat on the ground. */
const SLACK = { thigh: 1.15, out: 0, shin: 0.1, foot: 0.2 } as const;
