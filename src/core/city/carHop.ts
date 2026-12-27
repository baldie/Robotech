/**
 * Car hop (#2404): a mecha's footfall makes the parked cars near it jolt up on
 * their springs, rock once and settle, the nearest the most. Stand still and
 * they go still. It says "you are 12 m tall" without a word, as the water cup
 * did in Jurassic Park.
 *
 * View only: render/city/carHopView reads the `step` and `land` footfalls the
 * `RunStep` already carries (core/body/gait, Guardian's and Battloid's feet,
 * the Destroid's) and writes a car's drawn matrix. Nothing here changes a
 * car's state, its box or its alarm, and the shadow casters are not moved, so
 * the City shadows' cache (#795) keeps its maps while a mech walks.
 *
 * Engine-free. Taste call (pacing): seen and kept by David, every number
 * with it (#3289, Taste.md).
 */
import type { Vec3 } from '../math';

export const CAR_HOP = {
	/** A footfall of weight 1 (a Regult's step, the VF-1's) reaches this far (m). */
	reach: 14,
	/** Heavier feet reach further, by the square root of their weight, at most this many times. */
	reachMost: 2.5,
	/** Lift (m) of a car right beside a weight-1 footfall: a hand's width. */
	lift: 0.12,
	/** No car lifts more than this (m), whatever came down. */
	liftMost: 0.2,
	/** Roll (rad) at full lift: a tiny rock, away from the foot first. */
	roll: 0.035,
	/** Bounces a second: up, down, a smaller hop. */
	bounceHz: 2.4,
	/** The bounce dies away on this time constant (s)... */
	decayS: 0.13,
	/** ...and is over, drawn at rest again, after this long (s). */
	settleS: 0.6,
	/**
	 * A foot this far above or below a car's street (m) shakes nothing of it:
	 * a pod landing on a roof, a car on the deck under a bridge.
	 */
	level: 6,
	/** The Destroid Monster's foot (#927), 378 t, weighs this many of a pod's step. */
	giant: 3,
	/** A landing on the VF-1's own feet weighs up to this much more than a step, by how hard it came down. */
	landBoost: 0.5,
	/** At most this many cars hop for one footfall: the nearest. */
	most: 12
} as const;

/** `?carhop=off` (#2404, standard since #3289; render/city/carHopView, main.ts): `view`, the kill switch: the cars stand still. */
export function pickCarHop(search: string): boolean {
	const raw = new URLSearchParams(search).get('carhop')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The weight of the player's machine's footfall (Guardian or Battloid): a step
 * 1, a landing up to `1 + landBoost` by its thud's loudness (0.55 to 1,
 * core/guardian/view `landingThud`).
 */
export function craftHopWeight(landingSound: number | null): number {
	if (landingSound === null) return 1;
	return 1 + CAR_HOP.landBoost * Math.min(1, Math.max(0, (landingSound - 0.55) / 0.45));
}

/** How far (m) a footfall of `weight` reaches. */
export function hopReach(weight: number): number {
	return CAR_HOP.reach * Math.min(CAR_HOP.reachMost, Math.sqrt(Math.max(0, weight)));
}

/**
 * The lift (m) a footfall of `weight` at `foot` (its sole) gives a car
 * standing at `car`: full beside the foot, falling with the square of what is
 * left of its reach, measured along the street, 0 beyond it or off its level.
 */
export function hopAmp(foot: Vec3, car: Vec3, weight = 1): number {
	const reach = hopReach(weight);
	if (reach <= 0 || Math.abs(foot.y - car.y) > CAR_HOP.level) return 0;
	const d = Math.hypot(foot.x - car.x, foot.z - car.z);
	if (d >= reach) return 0;
	const left = 1 - d / reach;
	return Math.min(CAR_HOP.liftMost, CAR_HOP.lift * weight) * left * left;
}

/** The bounce's raw shape at `t` s: a decaying sine, signed. */
const wave = (t: number) =>
	Math.sin(2 * Math.PI * CAR_HOP.bounceHz * t) * Math.exp(-t / CAR_HOP.decayS);

/** The shape's highest point, so a hop's `amp` is its peak lift. */
const PEAK = (() => {
	let best = 0;
	for (let t = 0; t <= CAR_HOP.settleS; t += 0.001) best = Math.max(best, wave(t));
	return best;
})();

/**
 * A hop `t` s after the footfall, of peak lift `amp`: how high the car stands
 * (m, never below its rest: it bounces on its springs, its wheels stay on the
 * street) and how far it rolls (rad, signed). Both 0 before and once settled.
 */
export function hopAt(t: number, amp: number): { lift: number; roll: number } {
	if (t <= 0 || t >= CAR_HOP.settleS || amp <= 0) return { lift: 0, roll: 0 };
	const w = wave(t) / PEAK;
	return { lift: amp * Math.abs(w), roll: (CAR_HOP.roll * amp * w) / CAR_HOP.lift };
}

/** One car hopping: since when (s of the view's clock), how high at its peak, and which way it rolls. */
export interface Hop {
	readonly since: number;
	readonly amp: number;
	readonly side: 1 | -1;
}

/**
 * The cars hopping now, keyed by car. A new footfall restarts a car's hop only
 * when it would lift it higher than what is left of the one it is on: hops
 * never stack, so a walk does not pump a car into the air.
 */
export class CarHops<K> {
	private readonly live = new Map<K, Hop>();
	private now = 0;

	/** The view's clock (s): the run's, stepped on the fixed tick. */
	get clock(): number {
		return this.now;
	}

	/** How many hop now. */
	get size(): number {
		return this.live.size;
	}

	/** Car `key` kicked with peak lift `amp`, rolling to `side` first. Returns whether it (re)started. */
	kick(key: K, amp: number, side: 1 | -1): boolean {
		if (amp <= 0) return false;
		const was = this.live.get(key);
		if (was) {
			const left = was.amp * Math.exp(-(this.now - was.since) / CAR_HOP.decayS);
			if (left >= amp) return false;
		}
		this.live.set(key, { since: this.now, amp, side });
		return true;
	}

	/** Car `key` stops hopping now (dented, driven off, carried): drawn at rest again. */
	stop(key: K): boolean {
		return this.live.delete(key);
	}

	/** `dtS` seconds on; returns the cars that settled this step. */
	step(dtS: number): K[] {
		this.now += dtS;
		const settled: K[] = [];
		for (const [key, hop] of this.live)
			if (this.now - hop.since >= CAR_HOP.settleS) {
				this.live.delete(key);
				settled.push(key);
			}
		return settled;
	}

	/** Car `key`'s lift and roll now; null when it stands still. */
	at(key: K): { lift: number; roll: number } | null {
		const hop = this.live.get(key);
		if (!hop) return null;
		const { lift, roll } = hopAt(this.now - hop.since, hop.amp);
		return { lift, roll: roll * hop.side };
	}

	keys(): IterableIterator<K> {
		return this.live.keys();
	}

	/** A new run: every car still. Returns the ones that were hopping. */
	reset(): K[] {
		const was = [...this.live.keys()];
		this.live.clear();
		return was;
	}
}
