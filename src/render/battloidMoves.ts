/**
 * A Battloid's body answers what happens to it (#4079; David, 2026-12-30: "Yes",
 * "Yeah, I like that one", "Yes" and "Yes"): its knees take a landing, it slides
 * in on its feet from a change at speed, a hard hit rocks it away and it steps
 * to catch itself, and destroyed it drops to one knee and its head falls.
 *
 * View only, over the way it carries its weight (./weight), for the player's own
 * (main.ts) and for other players' (mp/remoteCraftGait) alike: it reads how the
 * machine moves and what core says struck it, on the sim clock, and no input
 * waits for it. The slide covers the ground core moves it over, no more.
 */
import { defaultCoverTuning } from '../core/guardian/cover';
import { defaultGuardianTuning, type GuardianTuning, type ModeState } from '../core/guardian/mode';
import { approach, clamp, smoothstep, type Vec3 } from '../core/math';
import type { CarriedGait, WeightCue } from './weight';

const DEG = Math.PI / 180;

/** Taste guesses (silhouettes, pacing), not yet seen by David. */
export const MOVES = {
	/**
	 * Landing: metres its hips sink at `from` m/s down (walking down a ramp it lands all the way, at up to 14) and at `full` (its own hop
	 * lands at about 47), how long the knees stay bent (ms, and more the harder), and seconds in and out.
	 */
	land: {
		from: 16,
		full: 66,
		soft: 0.7,
		hard: 4,
		ms: 260,
		extraMs: 260,
		in: 0.045,
		out: 0.1,
		tip: 4 * DEG
	},
	/**
	 * Sliding in: the speed (m/s) at the change that starts it, or up to `withinMs` before (boost
	 * is let go before a held change begins), and at which it has stopped;
	 * how far it leans back, its hips sink and each foot reaches ahead (m); seconds in and out.
	 */
	slide: {
		fast: 30,
		withinMs: 800,
		stopped: 1.5,
		lean: 10 * DEG,
		sink: 1.1,
		reach: [1.7, 0.3],
		in: 0.1,
		out: 0.16
	},
	/** Seconds the slide's own speed lags: coasting down, the gap is most of what is left; driven on, none of it. */
	lag: 0.25,
	/**
	 * A blow: how far it rocks from a light one to a hard one, the strengths (`ShieldHit`) those
	 * are, what one through a shield that is down counts as, ms it holds, seconds in and out.
	 */
	rock: {
		nudge: 1.2 * DEG,
		most: 9 * DEG,
		light: 0.5,
		heavy: 0.9,
		down: 0.8,
		ms: 170,
		in: 0.05,
		out: 0.15
	},
	/** Under fire: how much each blow takes off the next, how much at most, and seconds to shake it off. */
	worn: { by: 0.45, most: 0.85, tau: 1.1 },
	/** The step that catches it: how hard a blow (0..1) needs one, metres out and up, and its hips' sink; ms out, held, back. */
	step: { from: 0.45, out: 1.7, up: 0.5, sink: 0.45, outMs: 190, holdMs: 240, backMs: 330 },
	/** Destroyed: ms to its knee, the head's own fall, and how far the head and the body go. Over before the picture holds (MIA_TIMELINE.slowMs). */
	fall: { kneeMs: 650, headFromMs: 350, headMs: 900, nod: 36 * DEG, bow: 7 * DEG }
} as const;

/** What struck it: how hard (0..1), whether its shield was down, and where from, along and across the way its body faces. */
export interface Blow {
	readonly strength: number;
	readonly down: boolean;
	readonly ahead: number;
	readonly side: number;
}

export interface MovesCue {
	/** m/s along and across the way its body faces, + ahead and + right. */
	readonly ahead: number;
	readonly side: number;
	/** 0 Guardian .. 1 Battloid, and whether that is where it is headed. */
	readonly stand: number;
	readonly battloid: boolean;
	readonly grounded: boolean;
	/** m/s down it landed at since the last frame; 0: it did not. */
	readonly landed: number;
	readonly blow: Blow | null;
	/** 0..1: how much of the walk shows: its legs carry on. */
	readonly walk: number;
	/** A hand on something, or a car in it: a blow does not rock it. */
	readonly busy: boolean;
	readonly dtMs: number;
}

interface Way {
	readonly ahead: number;
	readonly side: number;
}

export interface Moves {
	/** Metres its hips are down from a landing, how deep that one goes, and ms of it left. */
	readonly sink: number;
	readonly deep: number;
	readonly landMs: number;
	/** Ms since it last went that fast. */
	readonly sinceFast: number;
	/** Changing at speed, and not yet stopped. */
	readonly fast: boolean;
	readonly slow: Way;
	/** 0..1 of the slide, and the way it goes: a unit of length. */
	readonly slide: number;
	readonly way: Way;
	/** Radians it is rocked, + ahead and + right, how far it is going and ms it holds there. */
	readonly rock: Way;
	readonly rockTo: Way;
	readonly rockMs: number;
	/** 0..1: how used to the blows it is. */
	readonly worn: number;
	/** The step that catches it: ms into it, which foot, and which way. */
	readonly step:
		(Way & { readonly ms: number; readonly foot: 'right' | 'left'; readonly k: number }) | null;
}

const NOWHERE: Way = { ahead: 0, side: 0 };

export const UNMOVED: Moves = {
	sink: 0,
	deep: 0,
	landMs: 0,
	sinceFast: Infinity,
	fast: false,
	slow: NOWHERE,
	slide: 0,
	way: { ahead: 1, side: 0 },
	rock: NOWHERE,
	rockTo: NOWHERE,
	rockMs: 0,
	worn: 0,
	step: null
};

/** `now` toward `to`, and there exactly once close: the merges wait on a pose that holds. */
const settle = (now: number, to: number, dtMs: number, tau: number) => {
	const next = approach(now, to, dtMs, tau);
	return Math.abs(to - next) < 1e-3 ? to : next;
};

/** Metres its hips sink from a landing at `speed` m/s down. */
export function landSink(speed: number): number {
	const { from, full, soft, hard } = MOVES.land;
	if (speed < from) return 0;
	return soft + (hard - soft) * clamp((speed - from) / (full - from), 0, 1);
}

/** How hard a blow lands, 0 a nudge .. 1. */
const hardness = ({ strength, down }: Blow) =>
	Math.max(smoothstep(MOVES.rock.light, MOVES.rock.heavy, strength), down ? MOVES.rock.down : 0);

const STEP_MS = MOVES.step.outMs + MOVES.step.holdMs + MOVES.step.backMs;

/** The moves a frame on. */
export function stepMoves(was: Moves, cue: MovesCue): Moves {
	const { ahead, side, stand, grounded, blow, dtMs } = cue;
	if (!(dtMs > 0)) return was;
	const { land, slide: s, rock: r, worn: w } = MOVES;

	// A landing: the knees give at once, stay a moment, and straighten.
	const hit = grounded && stand > 0 ? landSink(cue.landed) : 0;
	const deep = hit || was.deep;
	const landMs = hit
		? land.ms + land.extraMs * clamp(hit / land.hard, 0, 1)
		: Math.max(0, was.landMs - dtMs);
	const bent = grounded && landMs > 0 ? deep : 0;
	const sink = settle(was.sink, bent, dtMs, bent > was.sink ? land.in : land.out);

	// The slide: from a change made fast, for as long as it coasts down. Driven on, it runs out of it.
	const speed = Math.hypot(ahead, side);
	const slow = {
		ahead: approach(was.slow.ahead, ahead, dtMs, MOVES.lag),
		side: approach(was.slow.side, side, dtMs, MOVES.lag)
	};
	const coasting = Math.hypot(slow.ahead, slow.side) - speed > 0.25 * speed;
	const changing = cue.battloid && stand < 1;
	const sinceFast = speed > s.fast ? 0 : was.sinceFast + dtMs;
	const fast =
		cue.battloid &&
		speed > s.stopped &&
		((changing && sinceFast < s.withinMs) || (was.fast && (changing || !grounded || coasting)));
	const slides = fast && grounded && stand > 0 && coasting;
	const slide = settle(was.slide, slides ? 1 : 0, dtMs, slides ? s.in : s.out);
	const way = slides ? { ahead: ahead / speed, side: side / speed } : was.way;

	// A blow: away from where it came, less for each on the heels of another.
	let { rockTo, step } = was;
	let rockMs = Math.max(0, was.rockMs - dtMs);
	let worn = approach(was.worn, 0, dtMs, w.tau);
	if (blow && !cue.busy && cue.battloid && stand > 0) {
		const k = hardness(blow);
		const flat = Math.hypot(blow.ahead, blow.side);
		// From straight overhead it goes no way at all.
		const by = ((r.nudge + (r.most - r.nudge) * k) * (1 - worn)) / Math.max(flat, 0.3);
		const to = { ahead: -blow.ahead * by, side: -blow.side * by };
		// A light one does not cut short what a hard one began.
		if (rockMs <= 0 || Math.hypot(to.ahead, to.side) >= Math.hypot(rockTo.ahead, rockTo.side)) {
			rockTo = to;
			rockMs = r.ms;
		}
		if (!step && grounded && flat > 0.3 && k * (1 - worn) > MOVES.step.from) {
			const out = { ahead: -blow.ahead / flat, side: -blow.side / flat };
			step = { ...out, k, ms: 0, foot: out.side < -0.2 ? 'left' : 'right' };
		}
		worn = Math.min(w.most, worn + w.by * (0.4 + 0.6 * k));
	}
	if (step) {
		const ms = step.ms + dtMs;
		step = ms < STEP_MS && grounded ? { ...step, ms } : null;
	}
	const goes = rockMs > 0 ? rockTo : NOWHERE;
	const tau = rockMs > 0 ? r.in : r.out;
	const rock = {
		ahead: settle(was.rock.ahead, goes.ahead, dtMs, tau),
		side: settle(was.rock.side, goes.side, dtMs, tau)
	};
	return {
		sink,
		deep,
		landMs,
		sinceFast,
		fast,
		slow,
		slide,
		way,
		rock,
		rockTo,
		rockMs,
		worn,
		step
	};
}

/** Metres a foot is off where it stands: out to the right, up, and ahead. */
export type FootAt = readonly [right: number, up: number, ahead: number];

/** Going down for good, `ms` after the killing blow: 0..1 down onto its knee, and radians its head and body are bowed. */
export function fallen(ms: number): {
	readonly knee: number;
	readonly nod: number;
	readonly bow: number;
} {
	const f = MOVES.fall;
	const knee = clamp(ms / f.kneeMs, 0, 1);
	return {
		knee,
		nod: f.nod * smoothstep(f.headFromMs, f.headMs, ms),
		bow: f.bow * smoothstep(0, f.kneeMs, ms)
	};
}

/** Where the step's foot is `ms` in: how far out, and how far up, 0..1. */
function stepAt(ms: number): { readonly out: number; readonly up: number } {
	const { outMs, holdMs, backMs } = MOVES.step;
	const back = ms - outMs - holdMs;
	const arc = (k: number) => (k > 0 && k < 1 ? Math.sin(Math.PI * k) : 0);
	return {
		out: smoothstep(0, outMs, ms) * (1 - smoothstep(0, backMs, back)),
		up: arc(ms / outMs) + 0.6 * arc(back / backMs)
	};
}

export interface Stood {
	readonly stand: number;
	/** 0..1 down on its knee already. */
	readonly crouch: number;
	/** 0..1: how much of the walk shows. */
	readonly walk: number;
	readonly grounded: boolean;
	/** Ms since it was destroyed; null: it was not. */
	readonly downMs: number | null;
}

/** `gait` as the machine answers with it. The same object when nothing has happened to it. */
export function answeredGait(
	gait: CarriedGait,
	m: Moves,
	{ stand, crouch, walk, grounded, downMs }: Stood,
	tuning: GuardianTuning = defaultGuardianTuning
): CarriedGait {
	if (stand <= 0) return gait;
	const down = downMs !== null && stand >= 1 ? fallen(downMs) : null;
	const { sink, slide, rock, step } = m;
	if (!down && sink === 0 && slide === 0 && rock.ahead === 0 && rock.side === 0 && !step)
		return gait;
	const s = MOVES.slide;
	/** Shot down in the air it has nothing to kneel on. */
	const knee = down && grounded ? Math.max(down.knee, crouch) : 0;
	const upright = stand * (1 - smoothstep(0, 1, Math.max(crouch, knee)));
	// Its legs walk on under a landing or a blow, but not through a slide or a fall.
	const steps = (1 - slide) * (1 - smoothstep(0, 1, knee));
	const free = upright * (1 - walk * (1 - slide));
	/** The slide is all there by the time it is half stood up. */
	const slid = slide * (upright / stand) * smoothstep(0, 0.5, stand);
	const caught = step ? stepAt(step.ms) : { out: 0, up: 0 };
	const sunk =
		upright * sink * (1 - 0.4 * walk * (1 - slide)) +
		s.sink * slid +
		free * MOVES.step.sink * caught.out;
	const foot = (which: 'right' | 'left'): FootAt => {
		const reach = slid * s.reach[which === 'right' ? 0 : 1];
		const k = step?.foot === which ? free * step.k : 0;
		const out = k * MOVES.step.out * caught.out;
		return [
			reach * m.way.side + out * (step?.side ?? 0),
			k * MOVES.step.up * caught.up,
			reach * m.way.ahead + out * (step?.ahead ?? 0)
		];
	};
	const cover = tuning.cover ?? defaultCoverTuning;
	const high = (k: number) => (tuning.battloid.footHeight - cover.footHeight) * smoothstep(0, 1, k);
	/** What core has not brought its pivot down by, on its way to its knee. */
	const drop = knee > 0 ? high(knee) - high(tuning.cover ? crouch : 0) : 0;
	// A landing tips it a little over its knees.
	const tip = MOVES.land.tip * clamp(sink / MOVES.land.hard, 0, 1) * upright;
	const back = s.lean * slid;
	const over = gait.lean;
	/** Going down, it leans no way but over its knee. */
	const up = down ? 1 - down.knee : 1;
	const hurt = stand * (1 - 0.5 * smoothstep(0, 1, crouch)) * up;
	const pitch =
		(over?.pitch ?? 0) * up +
		tip -
		back * m.way.ahead +
		hurt * rock.ahead +
		(grounded && down ? down.bow : 0);
	const roll = (over?.roll ?? 0) * up - back * m.way.side + hurt * rock.side;
	return {
		...gait,
		right: gait.right * steps,
		left: gait.left * steps,
		bob: gait.bob * steps,
		...(gait.out !== undefined && { out: gait.out * steps }),
		...(gait.lift && {
			lift: { right: gait.lift.right * steps, left: gait.lift.left * steps }
		}),
		lean: {
			pitch,
			roll,
			about: tuning.battloid.footHeight * stand - high(tuning.cover ? crouch : 0),
			sink: sunk + drop
		},
		bend: { sink: sunk, right: foot('right'), left: foot('left') },
		...(down && { fall: { knee, nod: down.nod } })
	};
}

/** `direction` (unit, from the machine toward where it was struck) along and across a body that faces `heading`. */
export function blowFrom(
	hit: { readonly strength: number; readonly direction: Vec3; readonly down: boolean },
	heading: number
): Blow {
	const { x, z } = hit.direction;
	const sin = Math.sin(heading);
	const cos = Math.cos(heading);
	return {
		strength: hit.strength,
		down: hit.down,
		ahead: x * sin + z * cos,
		side: x * cos - z * sin
	};
}

/** What the player's own machine does this frame: how it moves (`cue`, ./weight), and what core's steps said happened to it. */
export function movesCue(
	mode: ModeState,
	cue: WeightCue,
	landed: number,
	blow: Blow | null
): MovesCue {
	const { ahead, side, stand, grounded, dtMs } = cue;
	return {
		ahead,
		side,
		stand,
		battloid: mode.form === 'battloid',
		grounded,
		landed,
		blow,
		walk: mode.gait * (1 - mode.park),
		busy: !!(mode.reach || mode.grip || mode.carry || mode.threw),
		dtMs
	};
}

/** `?battloidmoves=off` (#4079): `view`, the kill switch: it stands straight through all four, as before. */
export function pickBattloidMoves(search: string): boolean {
	const raw = new URLSearchParams(search).get('battloidmoves')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

const SIDES = {
	front: { ahead: 1, side: 0 },
	back: { ahead: -1, side: 0 },
	right: { ahead: 0, side: 1 },
	left: { ahead: 0, side: -1 }
} as const;

/**
 * `?shotblow=front|back|left|right` (#4079, capture only; `view`): one hard blow drawn from
 * that side, once it stands. `down` (`sim`): core's own killing blow then, from ahead of it.
 */
export function pickShotBlow(search: string): Blow | 'down' | null {
	const raw = new URLSearchParams(search).get('shotblow')?.trim().toLowerCase() ?? '';
	if (raw === 'down') return raw;
	return Object.hasOwn(SIDES, raw)
		? { strength: 1, down: false, ...SIDES[raw as keyof typeof SIDES] }
		: null;
}
