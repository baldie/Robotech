/**
 * The Cyclone's brake slide (#3587, standard on Earth since #3731): at speed, brake and full
 * steer together break its back wheel loose. The bike turns quickly round to
 * that side while it goes on the way it was going, and slides to a stop facing
 * back the way it came. Let go of the brake or the bars and it grips again,
 * pointing where they left it; Accelerate takes it off that way.
 *
 * It is one mark on the ride's record (`Drive.slide`), stepped on the fixed tick
 * by ./drive. Braking alone and steering alone are as they were.
 *
 * Every number is a guess (taste:pacing), to change by riding it.
 */
import type { FootIntent } from '../onfoot/pilot';

export interface BrakeSlideTuning {
	/** At this speed or faster along its nose (m/s) it breaks loose. */
	readonly from: number;
	/** How fast it turns, the bars all the way over (radians a second). */
	readonly turn: number;
	/** What the tyres take off its speed: this much (m/s²)... */
	readonly drag: number;
	/** ...and this share of it a second, so a faster slide is hardly a longer one. */
	readonly scrub: number;
}

export const BRAKE_SLIDE: BrakeSlideTuning = {
	// 45 km/h, the card's: a thumb braking and steering in slow traffic never sets it off.
	from: 12.5,
	// Half a turn in 0.8 s, over 9 m from the plain throttle's top and 16 from flat out.
	turn: 4.6,
	drag: 3,
	scrub: 3
};

/** Its back wheel loose; or, `grips`, let go and gripping again. Plain data. */
export interface BrakeSlide {
	/** Which way it turns: 1 its right, -1 its left. */
	readonly side: 1 | -1;
	/** How far it has left to turn (radians), to face back the way it came. */
	readonly left: number;
	/** Rolling backward yet, its wheel held straight until the brake has stopped that. */
	readonly grips?: true;
}

/** `?brakeslide=off` (standard on Earth since #3731; #3587): `sim`. Off, brake and steer together only brake and steer. */
export function pickBrakeSlide(search: string): boolean {
	return new URLSearchParams(search).get('brakeslide')?.trim().toLowerCase() !== 'off';
}

/**
 * The stick pushed all the way, into a back corner: the keys' (1, 1), or a round
 * stick's 45 degrees and 15 either side. Once sliding, a hand may stray further.
 */
const HANDS = { full: 0.9, start: 0.5, keep: 0.35 } as const;

/** Whether the rider's hands ask for it: brake and full steer, off Accelerate. `sliding`: they have it already. */
export function asksSlide(
	{ forward, right, gas }: Pick<FootIntent, 'forward' | 'right' | 'gas'>,
	sliding = false
): boolean {
	const least = sliding ? HANDS.keep : HANDS.start;
	return (
		!gas &&
		-forward >= least &&
		Math.abs(right) >= least &&
		Math.hypot(forward, right) >= HANDS.full
	);
}

/**
 * The slide as this step begins. `speed`: along its nose, m/s. `able`: a rider at
 * its bars, a motorcycle and not armour, both wheels down.
 */
export function slideNow(
	was: BrakeSlide | undefined,
	intent: Pick<FootIntent, 'forward' | 'right' | 'gas'>,
	speed: number,
	able: boolean,
	t: BrakeSlideTuning
): BrakeSlide | undefined {
	const side = intent.right < 0 ? -1 : 1;
	if (!was)
		return able && speed >= t.from && asksSlide(intent) ? { side, left: Math.PI } : undefined;
	if (!was.grips && able && side === was.side && asksSlide(intent, true)) return was;
	// Let go: done, unless it still rolls backward.
	return speed < -GRIPPED ? { ...was, grips: true } : undefined;
}

/** Rolling back slower than this (m/s), it has gripped. */
const GRIPPED = 0.5;

/** A sliding bike's speed one step on (m/s). */
export const slideSpeed = (speed: number, dt: number, t: BrakeSlideTuning): number =>
	Math.max(0, speed - (t.drag + t.scrub * speed) * dt);

/** How far it turns this step (radians, + to its right): with the wheel `steer` over, only while it still moves, and never past facing back. */
export const slideTurn = (
	{ side, left }: BrakeSlide,
	steer: number,
	speed: number,
	dt: number,
	t: BrakeSlideTuning
): number => (speed > 0 ? side * Math.min(left, t.turn * Math.max(0, steer * side) * dt) : 0);
