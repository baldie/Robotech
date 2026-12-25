/**
 * An Intruder's foot stomp as its record has it, and as it is drawn (#3017):
 * the numbers, the record and the pose. What makes one is ./footStomp; apart
 * from it so the render's foe looks (./pods) need none of the AI to read it.
 *
 * Engine-free. Taste call (pacing, silhouettes): every number is a guess, not
 * yet seen by David.
 */
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';

export const FOOT_STOMP = {
	/** Metres past its legs' front its foot can come down. */
	beyond: 1.5,
	/** Whoever is within this of the middle of the foot as it lands is under it, m on plan. */
	radius: 2.6,
	/** ...and no further than this over or under the street it stands on, m. */
	over: 2.5,
	/** Its fastest turn onto the pilot, rad/s: a sprint round its feet does not outrun it. */
	turn: 3.2,
	/** It brings the foot down once this square on, rad. */
	square: 0.2,
	/** Its foot goes up this long, then falls this long, ms; then it stands on it this long. */
	raiseMs: 500,
	dropMs: 280,
	plantMs: 350,
	/** A pilot this far out of its reach again, m, and it puts the foot back down. */
	slack: 1.5,
	/** How hard it brakes to a stand to stomp, m/s². */
	brake: 60,
	/** As fast a landing as the foot's is, m/s: its thud, its shake and what it breaks (core/body/stomp). */
	thud: 12,
	/** Drawn: how high its foot goes, and how far its body drops into the blow, m. */
	lift: 3.4,
	crouch: 1.6
} as const;

type Widen<T> = { readonly [K in keyof T]: number };
export type FootStompTuning = Widen<typeof FOOT_STOMP>;

/** A stomp under way, on the foe's record. */
export interface FootStomp {
	/** The foot going up (and held there while it turns), falling, on the street; or put back down, nobody there. */
	readonly phase: 'raise' | 'drop' | 'plant' | 'lower';
	/** Ms into the phase; `lower`, ms left of it. */
	readonly ms: number;
	/** Which foot: side A (0, +x of its facing) or B (1). */
	readonly side: 0 | 1;
	/** How far ahead of its body's middle the foot comes down, m. */
	readonly out: number;
	/** Where it comes down, from when it starts to fall. */
	readonly at?: Vec3;
	/** The run's clock on the step it landed: whoever was under it then was hit. */
	readonly landedAt?: number;
}

/** How its stomp has its legs, as drawn: which foot, how far up and ahead of its stance it is, and its body's drop, m. */
export interface StompPose {
	readonly side: 0 | 1;
	readonly up: number;
	readonly out: number;
	readonly crouch: number;
}

const ease = (k: number): number => k * k * (3 - 2 * k);

/** Its stomp's pose `alpha` of the way through a step; null for none. */
export function stompAt(
	s: FootStomp | null | undefined,
	alpha: number,
	t: FootStompTuning = FOOT_STOMP
): StompPose | null {
	if (!s) return null;
	const { side } = s;
	const late = (1 - alpha) * STEP_MS;
	const share = (ms: number, of: number) => Math.min(1, Math.max(0, ms / of));
	if (s.phase === 'raise' || s.phase === 'lower') {
		const k = ease(share(s.ms + (s.phase === 'raise' ? -late : late), t.raiseMs));
		return { side, up: t.lift * k, out: s.out * 0.5 * k, crouch: 0 };
	}
	if (s.phase === 'drop') {
		// It falls as a weight does, slow and then all at once.
		const k = share(s.ms - late, t.dropMs) ** 2;
		return { side, up: t.lift * (1 - k), out: s.out * (0.5 + 0.5 * k), crouch: t.crouch * k };
	}
	const k = 1 - ease(share(s.ms - late, t.plantMs));
	return { side, up: 0, out: s.out * k, crouch: t.crouch * k };
}
