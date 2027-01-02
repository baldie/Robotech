// What an Invid Scout's body does (#2909), read off its core record and
// nothing else: searching, noticing and coming for you each look different
// from across a street. It decides nothing. Every number is a guess (taste:
// pacing, silhouettes), not yet seen by David.
import { isSmoking } from '../../core/combat/damage';
import { followSignal, type Following } from '../../core/earth/colony/signals';
import type { RegisLine } from '../../core/earth/regis';
import { clawLift, limps, SCOUT, scoutEdgeClaw, scoutUp, type Scout } from '../../core/earth/scout';
import { armsOf, followSays, saysNothing, type Says } from './regisGesture';
import { harmOf } from './scoutHarm';
import { between, type BodyMove, type LegTurns, type ScoutLegs } from './scoutLegs';
import { armOf, bodyOf, followMien, plainMien, type Mien, type Minds } from './scoutMien';
import type { ScoutModel } from './scoutModel';

/** What it is at: on its rounds, stopped short at something, looking for it, after you, or bent over a Flower of Life (#3228). */
export const MOODS = ['rounds', 'notice', 'search', 'chase', 'tend'] as const;
export type Mood = (typeof MOODS)[number];

/** Its mood, by what it knows (core/earth/scout `stepScout`, where the same things stop it and send it). */
export function moodOf({ alert, mind }: Scout): Mood {
	if (alert.state === 'spotted') return 'chase';
	// An engine it feels stops it only as it starts; anything else, for as long as it sees it.
	const engine = mind.felt?.quietMs === 0 ? mind.felt : null;
	if (engine ? alert.state === 'heard' && engine.ms < SCOUT.startle.ms : alert.sees)
		return 'notice';
	if (alert.state === 'heard') return 'search';
	return mind.tends ? 'tend' : 'rounds';
}

/**
 * How it holds an arm, radians from how the model stands: a crab's pincers, the
 * elbow high and out, the claw slanting in (#3176). Either arm: its turns mirror.
 * The upper arm lies close under the shell, so it rises only as it rolls over (#3226).
 */
export interface Arm {
	/** Swung ahead (below 0), raised at the shoulder, and rolled over forwards. */
	readonly ahead: number;
	readonly raise: number;
	readonly over: number;
	/**
	 * The claw swung ahead and up about its pad (above 0), so the pad stays outside and
	 * the thumb inside however high it goes; then opened, its tip out from the other's.
	 */
	readonly swing: number;
	readonly open: number;
	/** The thumb, opened (below 0). */
	readonly thumb: number;
}

/** How it carries itself in a mood. Radians and metres, from how the model stands. */
interface Carriage extends Arm {
	readonly up: number;
	/** Its body over its feet: sat back from where it stands. */
	readonly back: number;
	readonly pitch: number;
	/** The eye: how far it sweeps either side, and its light at the middle and the ends of that. */
	readonly sweep: number;
	readonly lit: number;
	readonly dim: number;
}

const CARRIAGE: Record<Mood, Carriage> = {
	// Easy, claws folded in before it, the eye idling.
	rounds: {
		up: 0.04,
		back: 0,
		pitch: 0,
		ahead: -0.2,
		raise: 0.3,
		over: 0.3,
		swing: 0.6,
		open: 0.45,
		thumb: 0,
		sweep: 0.3,
		lit: 0.6,
		dim: 0.35
	},
	// Reared up, its pincers high and wide open, dead still, the eye full on what it noticed.
	notice: {
		up: 0.07,
		back: 0.18,
		pitch: -0.3,
		ahead: 0,
		raise: 0.5,
		over: 0.4,
		swing: 1.2,
		open: 0.42,
		thumb: -0.4,
		sweep: 0,
		lit: 1,
		dim: 1
	},
	// Down low, nose to the ground, claws in under it, the eye going from side to side.
	search: {
		up: -0.06,
		back: 0,
		pitch: 0.18,
		ahead: -0.3,
		raise: 0.25,
		over: 0.4,
		swing: 0.95,
		open: 0.66,
		thumb: -0.15,
		sweep: 0.6,
		lit: 1,
		dim: 0.25
	},
	// Leant into it, both pincers out ahead and about to close.
	chase: {
		up: 0.02,
		back: 0,
		pitch: 0.12,
		ahead: -0.35,
		raise: 0.3,
		over: 0.3,
		swing: 0.95,
		open: 0.65,
		thumb: -0.5,
		sweep: 0,
		lit: 1,
		dim: 1
	},
	// Bowed right down over the plant, both claws in among its vines, the eye soft and on it (#3228).
	tend: {
		up: -0.2,
		back: -0.15,
		pitch: 0.28,
		ahead: -0.38,
		raise: 0.1,
		over: 0.4,
		swing: 1.1,
		open: 0.72,
		thumb: -0.2,
		sweep: 0.08,
		lit: 0.75,
		dim: 0.6
	}
};
/** How a claw goes out as the Regis speaks through it (#3916), added to how it holds it reared up. */
const SAID: Arm = { ahead: -0.2, raise: 0.08, over: 0, swing: -0.35, open: -0.1, thumb: -0.2 };
/** Its claws at work among the vines: how far they open and shut (radians), and how often (ms). */
const WORK = { by: 0.07, everyMs: 2600 } as const;
/** The arm that strikes: up where it can be seen coming, then down on what is in front. */
const RAISED: Arm = {
	ahead: -0.3,
	raise: 0.45,
	over: 0.28,
	swing: 2.1,
	open: 0,
	thumb: -0.7
};
const STRUCK: Arm = { ahead: -0.38, raise: 0, over: 0.2, swing: 1.15, open: 0.35, thumb: 0 };
/** The other arm the while: held back, out of its way. */
const GUARD: Arm = { ahead: -0.2, raise: 0.3, over: 0.4, swing: 1.2, open: 0.7, thumb: 0 };
/** Both once it is down: fallen on the ground, a little open. */
const FALLEN: Arm = { ahead: -0.17, raise: 0, over: 0.2, swing: 0.9, open: 0.67, thumb: -0.5 };
/** Both in the air (#3301): folded low and close under its nose, turned in. */
const TUCKED: Arm = { ahead: -0.17, raise: 0, over: 0.45, swing: 1.15, open: 0.32, thumb: 0 };
/** Both carrying a stolen canister (#4369): cupped forward in front of its chest. */
const CARRY: Arm = { ahead: -0.45, raise: 0.35, over: 0.25, swing: 1.25, open: 0.25, thumb: -0.15 };
/** This far into its legs going out behind it, they no longer mind where its feet stood. */
const FREE = 0.2;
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
	/** How far it is into how it flies, 0 to 1 (#3301): its legs out behind it. */
	air: number;
	/** Ms since it went down; 0 while it is up. */
	fallen: number;
	/** The Regis speaking through it (#3916). */
	readonly says: Says;
	/** What it shows of what is on its mind (#4061); null where no evidence is kept. */
	mien: Mien | null;
	/** The order it is under (#4065), and for how long it has been that one. */
	order: Following | null;
}

/** How flat out it goes on its rounds, of a chase's 1. */
const EASY = 0.34;
/** How flat out it is at `speed` (m/s), 0 to 1: its rounds and its chase look as different as ever, though little apart in pace (#3417). */
export function strideOf(speed: number): number {
	const { rounds, chase } = SCOUT.speed;
	if (speed <= rounds) return (EASY * Math.max(0, speed)) / rounds;
	return Math.min(1, EASY + ((1 - EASY) * (speed - rounds)) / (chase - rounds));
}

/** `s` as it is, with nothing to come out of. One already down when first seen is long gone. */
export function settledOn(s: Scout): Motion {
	const mood = { rounds: 0, notice: 0, search: 0, chase: 0, tend: 0 };
	mood[moodOf(s)] = 1;
	return {
		mood,
		health: s.health.left,
		run: strideOf(s.speed),
		pivot: 0,
		air: s.flight?.legs ?? 0,
		fallen: scoutUp(s) ? 0 : FALL.goneMs,
		says: saysNothing(),
		mien: null,
		order: null
	};
}

/** How soon it takes on a mood, bows over a plant, gets over a hit, and gets into its stride, ms. */
const EASE = { mood: 110, tend: 340, hit: 160, stride: 90, legs: 150 } as const;
/** Down: how long it takes to fall, and then to settle flat (#4097); until when it lies, and when it has sunk into the ground, ms. */
export const FALL = { dropMs: 650, flatMs: 420, lieMs: 6000, goneMs: 8000 } as const;

/** Which way it turned in its last step, radians. */
const turned = (s: Scout) => {
	const by = s.heading - s.before.heading;
	return Math.atan2(Math.sin(by), Math.cos(by));
};
/** Radians in one step that is turning flat out (core's 60 Hz). */
const FLAT_OUT = SCOUT.turn / 60;

/** `m` `ms` on, after `s`, the Regis speaking `line`. `minds`: what is on theirs, in a run that has that. */
export function followScout(
	m: Motion,
	s: Scout,
	ms: number,
	line?: RegisLine | null,
	minds?: Minds | null
): void {
	if (minds) m.mien ??= plainMien();
	const free = minds && line?.who !== s.id ? minds : null;
	m.order = free ? followSignal(m.order, s, ms) : null;
	// Its claw up, somebody in its sight, or in the air: it has eyes for that.
	const heeds = !s.claw && !s.alert.sees && !s.flight;
	if (m.mien) followMien(m.mien, s, ms, free, heeds ? m.order : null);
	followSays(m.says, line, s.id, ms);
	// As core has it; killed up there, its legs go limp.
	m.air = s.flight?.legs ?? m.air * Math.exp(-ms / EASE.legs);
	if (!scoutUp(s)) {
		m.fallen = Math.min(FALL.goneMs, m.fallen + ms);
		m.health = s.health.left;
		return;
	}
	const by = (tau: number) => 1 - Math.exp(-ms / tau);
	// Spoken through (#3916), it rears up as at something it has noticed.
	const now = line?.who === s.id ? 'notice' : moodOf(s);
	for (const mood of MOODS)
		m.mood[mood] +=
			((mood === now ? 1 : 0) - m.mood[mood]) * by(now === 'tend' ? EASE.tend : EASE.mood);
	m.health += (s.health.left - m.health) * by(EASE.hit);
	const pace = s.flight ? 0 : strideOf(s.speed);
	m.run += (pace - m.run) * by(EASE.stride);
	const turns = s.flight?.phase === 'air' ? 0 : Math.min(1, Math.abs(turned(s)) / FLAT_OUT);
	m.pivot += (turns - m.pivot) * by(EASE.stride);
}

/** The furthest a foot goes ahead of or behind the middle of its step (m), and how high, walking and flat out. */
const STEP = { long: 0.5, high: [0.1, 0.18] } as const;
/** A foot's way round one stride: down for this share of it, as long as the body takes to pass over it (#3186). */
export const DOWN = (2 * STEP.long) / (2 * SCOUT.stride);
/** The middle of a step is this far ahead of where the foot stands (m): the knee stands well behind the hip. */
const LEAD = 0.1;
/** Flat out it rides this much higher (m), or its knees have no room under its shell to lift its feet (#3226). */
const RIDE = 0.05;
/** However low it is, a foot clears the ground by this (m). */
const LEAST = 0.05;
/** In the air, how far the heel comes up and the toe drops, radians. */
const TILT = { heel: 0.1, toe: 0.2 } as const;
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

/** At a limp (#3236): how far it sinks (m) and tips (radians) onto its bad leg, and how little it lifts it (m). */
const LIMP = { sag: 0.11, roll: 0.09, drag: 0.02 } as const;
/** How far into that it is, 0 to 1, its bad foot `at` of the way round its stride: down on it, and quickly off. */
function sagAt(at: number): number {
	const k = part(at + 0.12) / (DOWN + 0.24);
	return k < 1 ? Math.sin(Math.PI * k) ** 2 : 0;
}

/** Which claw a Scout strikes with: its own, always the same one. */
export const strikesWith = (s: Scout): 'L' | 'R' => (s.id % 2 ? 'L' : 'R');

/** How far through its reach a claw is: out as it comes down, then back to its side. */
export function clawOut(s: Scout): number {
	const { claw } = s;
	if (claw?.phase === 'swipe') return 1 - clawLift(claw, s.edge);
	if (claw?.phase === 'rest')
		return 1 - smooth(Math.min(1, claw.ms / scoutEdgeClaw(s.edge).restMs));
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
	const held = (key: keyof Carriage) =>
		MOODS.reduce((sum, mood) => sum + CARRIAGE[mood][key] * m.mood[mood], 0);
	/** Flying, it holds itself level and still. */
	const lands = 1 - m.air;
	const c = { up: held('up') * lands, back: held('back') * lands, pitch: held('pitch') * lands };
	const out = clawOut(s);
	const lift = clawLift(s.claw, s.edge);
	// Hurt or knocked back (#3585): thrown back, and from half its health it hangs to one side and its eye fails.
	const knocked = s.knocked ? Math.min(1, s.knocked.ms / 700) : 0;
	const flinch = Math.max(Math.min(1, Math.max(0, (m.health - s.health.left) / 2)), knocked);
	const hurt = isSmoking(s.health) ? 1 : 0;
	const side = strikesWith(s) === 'L' ? 1 : -1;
	// What is on its mind (#4061), as far as nothing else has its body: least of all bent over a plant.
	const { mien } = m;
	const free = Math.max(0, 1 - lift - out);
	const minds = mien ? lands * free * (1 - flinch) * (1 - m.mood.tend) : 0;
	const walks = Math.min(1, m.run * 6);
	const shows = mien && bodyOf(mien, minds, side, hurt, walks);
	if (shows) {
		c.up += shows.up;
		c.back += shows.back;
		c.pitch += shows.pitch;
	}

	// Its feet, by the ground it has covered: one comes down every `stride`, as it is heard to.
	const { position: a } = s.before;
	const back = Math.hypot(s.position.x - a.x, s.position.z - a.z) * (1 - alpha);
	const round = (s.walked - back) / (2 * SCOUT.stride);
	const long = STEP.long * walks;
	/** Its bad leg (#3236): the one it hangs over, away from the claw it strikes with. */
	const bad = strikesWith(s) === 'L' ? 1 : 0;
	const limp = limps(s) ? walks : 0;
	const sag = limp * sagAt(round + bad / 2);
	// Low over its feet it lifts them less: its knees are close under its shell.
	const low = Math.min(0, c.up) - 0.08 * hurt - 0.12 * (out + lift) - LIMP.sag * sag;
	const high = Math.max(LEAST, mix(...STEP.high, m.run) + low) * walks;
	// Turning where it stands, it treads round.
	const treads = m.pivot * (1 - walks);
	const tread = (s.heading / TURN) * TREAD.times;
	const foot = (side: number) => {
		// Its bad one it drags.
		const step = footAt(round + side / 2, long, limp && side === bad ? LIMP.drag * walks : high);
		const lift = Math.max(0, Math.sin(TURN * (tread + side / 2)));
		const tilt = step.up / STEP.high[1];
		return {
			ahead: mix(step.ahead + LEAD * walks, SPRAWL.ahead, by(WHEN.ahead)),
			// ...drawn up off the ground on its way over.
			up:
				mix(step.up + TREAD.high * treads * lift, SPRAWL.up, fall) + 0.62 * dropped * (1 - dropped),
			out: SPRAWL.out * by(WHEN.out),
			heel: TILT.heel * tilt * up,
			toe: TILT.toe * tilt * up,
			turn: SPRAWL.turn * by(WHEN.turn),
			topple: SPRAWL.topple * by(WHEN.topple)
		};
	};
	/** Lowest with a foot under it, up between. */
	const bob = -Math.cos(2 * TURN * (round - DOWN / 2)) * mix(0.03, 0.08, m.run) * walks;
	const sway = Math.sin(TURN * round) * walks;

	// Its eye, and its whole front a little with it: a joint turns the other way round from a heading.
	const look = Math.sin((s.mind.ms / SWEEP_MS) * TURN);
	const fixed = mien ? mien.fix * lands * free * (1 - flinch) : 0;
	const eye = mix(held('sweep') * look, -(mien?.eye ?? 0), fixed);
	const idle = mix(held('lit'), held('dim'), look * look);
	const light = mix(idle, 1, fixed * (mien?.lit ?? 0));

	const flicker = hurt * (Math.sin(s.mind.ms / 37) * Math.sin(s.mind.ms / 91) > 0.35 ? 0.7 : 0);

	// Down: its legs go, it drops on its belly between them, and its light goes out.
	const dropped = Math.min(1, m.fallen / FALL.dropMs);
	const by = (late: number) => dropped ** late;
	const fall = by(WHEN.body);
	// It gives under its own weight as it lands: quickly, then slower.
	const settled = Math.min(1, Math.max(0, m.fallen - FALL.dropMs) / FALL.flatMs);
	const flat = 1 - (1 - settled) ** 2;
	const sunk = Math.max(0, (m.fallen - FALL.lieMs) / (FALL.goneMs - FALL.lieMs));
	const up = 1 - fall;

	const move: BodyMove = {
		up:
			(mix(c.up + RIDE * m.run * (1 - lift), 0.01, out) +
				bob -
				LIMP.sag * sag -
				0.07 * hurt -
				0.1 * flinch) *
				up -
			BELLY * fall,
		ahead: (-c.back * (1 - out - lift) + 0.02 * out - 0.2 * flinch - 0.08 * lift) * up,
		pitch: (c.pitch - 0.24 * flinch - 0.12 * lift + 0.14 * out) * up + 0.07 * fall,
		yaw: (0.25 * eye + (shows?.yaw ?? 0) + side * (0.2 * lift - 0.08 * out)) * up,
		roll: (0.05 * sway + 0.14 * hurt * side + LIMP.roll * sag * side + (shows?.roll ?? 0)) * up
	};
	const tall = mix(1, FLAT, flat);
	model.shift(0, move.up, move.ahead, tall);
	model.root.position.y -= 1.5 * sunk;
	// Pressed flatter, it is tipped less.
	model.turn('Body', move.pitch * tall, move.yaw, move.roll);
	model.turn('Eye', 0, eye * up);
	model.glow(mix(light, 0, flicker) * (1 - fall));
	model.wear(harmOf(s.health, s.id, fall));

	const said = armsOf(m.says);
	for (const [leg, late] of [
		['L', 0],
		['R', 1]
	] as const) {
		stand(
			model,
			leg,
			m.air
				? between(legs.reach(leg, move, foot(late)), legs.trail(m.air), m.air / FREE)
				: legs.reach(leg, move, foot(late))
		);
		// The arm on that side: with the stride, up to strike, and down across its front.
		const strikes = strikesWith(s) === leg;
		const swing = 0.12 * sway * (leg === 'L' ? 1 : -1);
		// One claw, then the other.
		const work = WORK.by * m.mood.tend * Math.sin((s.mind.ms / WORK.everyMs + late / 2) * TURN);
		const carries = s.thief?.carries && scoutUp(s) ? 1 : 0;
		const arm = (key: keyof Arm, add = 0) => {
			const blow = strikes ? RAISED[key] * lift + STRUCK[key] * out : GUARD[key] * (lift + out);
			const rest = held(key) + add + SAID[key] * said[leg];
			const shown = mien ? mix(rest, armOf(mien, key, rest, !strikes, s.mind.ms), minds) : rest;
			const heldCarry = mix(shown * free + blow, CARRY[key], carries);
			return mix(mix(heldCarry, TUCKED[key], m.air), FALLEN[key], fall);
		};
		model.turn(`Arm.${leg}`, arm('over'), arm('ahead', swing), arm('raise'));
		model.turn(`Claw.${leg}`, 0, arm('open', 0.45 * flinch + work), -arm('swing', 0.6 * flinch));
		model.turn(`Thumb.${leg}`, arm('thumb', -0.5 * flinch));
	}
	return true;
}

/** Turns the joints of a leg as `reach` has them. */
export function stand(model: ScoutModel, leg: 'L' | 'R', t: LegTurns): void {
	model.turn(`Thigh.${leg}`, ...t.thigh);
	model.turn(`Knee.${leg}`, ...t.knee);
	model.turn(`Shin.${leg}`, ...t.shin);
	model.turn(`Foot.${leg}`, ...t.foot);
}

/** How far down its body goes to lie on the ground, m... */
const BELLY = 0.94;
/** ...and each leg the while: slid out from under it, turned to its side and fallen over. */
const SPRAWL = { ahead: -0.71, up: 0.05, out: 0.94, turn: 1.52, topple: 1.39 } as const;
/**
 * How late each part of a fall comes, as a power of how far through it is: its legs go out
 * first, so its knees are from under its shell before that comes down on them (#3226).
 */
const WHEN = { out: 0.27, turn: 0.51, ahead: 1.44, topple: 1.18, body: 2.92 } as const;
/** Fallen, how tall what lies there ends up, of what it was (#4097): crushed down onto its folded legs. */
const FLAT = 0.64;
