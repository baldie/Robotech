/**
 * Footwork (#1150): how a foe moves its feet in a fight. David, 2026-12-12:
 * "I want them to feel less 'dumb'. For example, they should be able to walk
 * backwards, strafe".
 *
 * Before this a foe charging a Veritech it had spotted (#585) walked up to
 * its stand-off and stopped dead: it shot from that one spot, and took every
 * round sent back, till one of the two was down. Now, while it holds there:
 *
 * - **Backpedal.** The machine comes inside a share of its stand-off and it
 *   steps back down its street, away, still facing it and still firing,
 *   slower than it walks forward; round the corner if the street runs out.
 * - **Side-step.** Between bursts it shifts across its street, one side then
 *   the other, sooner when it is hit or the machine's nose is on it.
 *
 * - **Keep the shot** (#2671). A walker owed a burst does not step out of its
 *   own line of fire: it backs up as far as the line holds and stands there
 *   till the burst is away (`keepShot`). Then it may step behind the corner.
 *
 * Only against the machine. A pilot on foot it does not fear (David, #411:
 * "Intruder is not afraid of you if you're on foot"): it stands square on
 * and walks its fire in, as before.
 *
 * **The kinds stay different** (David: "the different AIs definitely feel
 * different from each other"): a row per unit type, never one number.
 * - The Regult (a grunt) shuffles: a short step, seldom, as often not; it
 *   backs up late and slowly, so it can be run down.
 * - The Glaug (the officer) is brisk: a wide step every gap between bursts,
 *   at once when hit; it keeps its distance well.
 * - The boss never gives ground (#910: relentless) and is never still: it
 *   glides from side to side the whole time it fires.
 *
 * How it sits in the mind (#813): a `Footing` on the foe's roam state,
 * stepped inside guide/roam stepRoam on the fixed step; it rolls on the
 * foe's own seeded generator, and only while it holds. guide/roam turns the
 * footing into velocity. Engine-free, no clock.
 *
 * Standard; `?footwork=off` is the kill switch (`sim`: it changes the rules).
 * Every number in FOOTWORK is a guess (taste:pacing), not yet seen by David.
 */
import type { Role } from '../waves/waves';

/** How one unit type moves its feet at its stand-off. */
export interface Foot {
	/**
	 * Backpedal: it starts to back up with the machine inside this share of
	 * its stand-off, and stops once it is back out past `backOut`. 0: never.
	 */
	readonly back: number;
	readonly backOut: number;
	/** ...at this ground speed, m/s. */
	readonly backSpeed: number;
	/** Side-step: how far across the free width of its street it steps, 0-1. 0: never. */
	readonly lateral: number;
	/** ...at this ground speed, m/s. */
	readonly sideSpeed: number;
	/** ...after standing this long at the last one, ms, least and most. */
	readonly restMs: readonly [number, number];
	/** ...if it does: the chance, 0-1, that a rest ends in a step and not another rest. */
	readonly chance: number;
	/** Hit while it rests, it steps within this, ms; null, a hit does not hurry it. */
	readonly flinchMs: number | null;
}

/** Each unit type's footwork, by wave role. */
export type Footworks = Readonly<Record<Role, Foot>>;

export const FOOTWORK = {
	// The grunt: backs up only with the machine nearly on it, at a third of its walk.
	tactical: {
		back: 0.4,
		backOut: 0.55,
		backSpeed: 9,
		lateral: 0.6,
		sideSpeed: 10,
		restMs: [2500, 5000],
		chance: 0.5,
		flinchMs: 700
	},
	// The officer: holds you at two thirds of its range, and does not stand to be shot.
	officer: {
		back: 0.65,
		backOut: 0.8,
		backSpeed: 20,
		lateral: 1,
		sideSpeed: 18,
		restMs: [900, 1800],
		chance: 1,
		flinchMs: 200
	},
	// The green Queadluun-Rau (#1834): the boss's dance, a little slower and with a breath in it.
	armour: {
		back: 0,
		backOut: 0,
		backSpeed: 0,
		lateral: 1,
		sideSpeed: 14,
		restMs: [300, 900],
		chance: 1,
		flinchMs: 400
	},
	// The siege walker (#1836): never a step back, and slow to the side; it stands to shoot.
	siege: {
		back: 0,
		backOut: 0,
		backSpeed: 0,
		lateral: 0.3,
		sideSpeed: 5,
		restMs: [3000, 6000],
		chance: 0.4,
		flinchMs: null
	},
	// The boss: never a step back, never still.
	boss: {
		back: 0,
		backOut: 0,
		backSpeed: 0,
		lateral: 1,
		sideSpeed: 16,
		restMs: [0, 300],
		chance: 1,
		flinchMs: null
	}
} as const satisfies Footworks;

/**
 * It keeps this far inside its street's edge, metres: the sidewalk, the
 * parked cars, and half its own width.
 */
export const KERB = 8;

/** With the machine's nose this squarely on it (guide/roam's `threat`, 0-1), its rests run twice as fast. */
export const UNDER_AIM = 0.5;

/** `?footwork=off` (#1150): the kill switch; foes stand to shoot, as before. On otherwise. */
export function footworkEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('footwork')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The footwork a foe of `role` has: with no role (a run without waves), the power armour's, the boss's. */
export function footOf(table: Footworks, role: Role | undefined): Foot {
	return table[role ?? 'boss'];
}

/** One foe's footing, kept in its roam state. */
export interface Footing {
	/** It is backing up. */
	readonly backing: boolean;
	/** Where across its street it stands or steps to, metres off the centre line. */
	readonly lat: number;
	/** Ms it still rests where it stands before its next side-step. */
	readonly restMs: number;
	/** What it had taken when last looked at (`markOf`): a change is a hit. */
	readonly mark: number;
}

export function createFooting(mark = 0): Footing {
	return { backing: false, lat: 0, restMs: 0, mark };
}

/** What one step of a foe's footing reads. */
export interface FootInput {
	readonly foot: Foot;
	/** It holds at its stand-off on a charge, the machine inside it. */
	readonly holding: boolean;
	/** Metres to the machine on plan, and its stand-off. */
	readonly gap: number;
	readonly standoff: number;
	/** Its street's free half-width (`freeHalf`), and how far off the centre line it is now, metres. */
	readonly half: number;
	readonly off: number;
	/** How squarely the machine's nose is on it, 0-1. */
	readonly threat: number;
	/** What it has taken so far (`markOf`). */
	readonly mark: number;
	readonly dtMs: number;
	/** Its own seeded generator. */
	readonly r: () => number;
}

/** A street's free half-width for footwork: its half-width less the kerb, never under 0. */
export const freeHalf = (width: number): number => Math.max(0, width / 2 - KERB);

/** A number that changes whenever the foe is hit: its hull's hits left, and its shield's last hit. */
export function markOf(left: number, shieldHitAt: number | null | undefined): number {
	return left * 4096 + (shieldHitAt != null && Number.isFinite(shieldHitAt) ? shieldHitAt : 0);
}

/** One fixed step of a foe's footing. Off its stand-off, it is back in line: nothing held. */
export function stepFooting(was: Footing, i: FootInput): Footing {
	const f = i.foot;
	if (!i.holding) return { backing: false, lat: 0, restMs: was.restMs, mark: i.mark };
	const share = i.standoff > 0 ? i.gap / i.standoff : 1;
	const backing = f.back > 0 && (was.backing ? share < f.backOut : share < f.back);
	let { lat, restMs } = was;
	lat = Math.max(-i.half, Math.min(i.half, lat));
	// Backing up it keeps its line across the street: one thing at a time.
	if (backing || f.lateral <= 0 || i.half <= 0) return { backing, lat, restMs, mark: i.mark };
	// It rests once it has got where it was stepping to.
	if (Math.abs(i.off - lat) < 1) {
		restMs -= i.dtMs * (i.threat >= UNDER_AIM ? 2 : 1);
		if (f.flinchMs !== null && i.mark !== was.mark) restMs = Math.min(restMs, f.flinchMs);
		if (restMs <= 0) {
			restMs = f.restMs[0] + i.r() * (f.restMs[1] - f.restMs[0]);
			if (f.chance >= 1 || i.r() < f.chance) {
				// The other side from where it stands; from the middle, either.
				const side = Math.abs(lat) > 0.5 ? -Math.sign(lat) : i.r() < 0.5 ? -1 : 1;
				lat = side * i.half * f.lateral * (0.6 + 0.4 * i.r());
			}
		}
	}
	return { backing, lat, restMs, mark: i.mark };
}

/** A place on plan, and a velocity on it. */
interface Flat {
	readonly x: number;
	readonly z: number;
}

/** It looks this far past where it would come to rest for its line of fire, metres. */
export const SHOT_MARGIN = 1.5;
/** Its guns blocked where it stands, it looks this far the other way for a line, metres. */
export const SHOT_ANGLE = 6;

/**
 * The step a foe owed a burst takes (#2671). At a street's edge the backpedal
 * carried a Regult out of its own view before its wind-up was over; it came
 * back, wound up afresh and backed out again, for as long as you stood there.
 *
 * It takes the step it wants while its guns keep their line to the machine
 * from where that step would come to rest, and stands if they would lose it.
 * With no line where it stands and none ahead, it goes the other way if that
 * opens one. With none there either it is free to go: standing would not help.
 *
 * `clear` is what it can judge: the line from a place to the machine it sees.
 */
export function keepShot(
	at: Flat,
	want: Flat,
	accel: number,
	clear: (p: Flat) => boolean
): { readonly x: number; readonly z: number } {
	const speed = Math.hypot(want.x, want.z);
	if (speed < 1e-6) return want;
	const from = (d: number) => ({
		x: at.x + (want.x / speed) * d,
		z: at.z + (want.z / speed) * d
	});
	if (clear(from((speed * speed) / (2 * accel) + SHOT_MARGIN))) return want;
	if (clear(at)) return { x: 0, z: 0 };
	return clear(from(-SHOT_ANGLE)) ? { x: -want.x, z: -want.z } : want;
}
