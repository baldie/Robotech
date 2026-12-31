// Down into the saddle out of the air (#4263): core has them on the Cyclone from the step
// their soles come level with it, and this draws the last of the fall, from there to the
// seat at the speed they fell, astride and reaching for the bars. ./rideLook steps it and
// ./ridePose lays it over the seated pose. Looks only; every number is a guess (Taste.md),
// not yet seen by David.
import { add, smoothstep, type Vec3 } from '../../core/math';
import type { RidePose } from './ridePose';

export const SADDLE_DROP_POSE = {
	/** As it is at this far over the seat (m) and higher. */
	full: 0.9,
	/** The boots held out from the pegs (m), and the back straighter than sat (radians). */
	out: 0.2,
	lean: -0.35,
	/** How far the hands are off the bars: they have them as the seat comes. */
	free: 0.75
} as const;

/** The fall goes on quickening as it is drawn (m/s², onfoot/pilot `gravity`). */
const GRAVITY = 20;

export type Dropped = Pick<RidePose, 'drop' | 'dropRight' | 'dropAhead'>;
export const NOT_DROPPED: Dropped = { drop: 0, dropRight: 0, dropAhead: 0 };

export function createSaddleDrop() {
	let from = { up: 0, right: 0, ahead: 0 };
	let up = 0;
	let v = 0;
	return {
		/** They came down onto it, `at` beside its middle and `over` it (m), at `speed` (m/s). */
		on(at: { readonly right: number; readonly ahead: number }, over: number, speed: number) {
			up = Math.max(0, over);
			from = { up, right: at.right, ahead: at.ahead };
			v = speed;
		},
		stop() {
			up = 0;
		},
		/** `dt` ms on; null once they are sat. */
		step(dt: number): Dropped | null {
			if (!up) return null;
			v += (GRAVITY * dt) / 1000;
			up -= (v * dt) / 1000;
			if (up <= 0) up = 0;
			if (!up) return null;
			// Over to the middle of it as they come down.
			const k = up / from.up;
			return { drop: up, dropRight: from.right * k, dropAhead: from.ahead * k };
		}
	};
}

/** What it adds to a rider sat in the saddle, in the file's frame (their right is -x): null, sat. */
export function overSaddle({ drop, dropRight, dropAhead }: RidePose) {
	if (!drop) return null;
	const k = smoothstep(0, SADDLE_DROP_POSE.full, drop);
	return {
		k,
		hips: (at: Vec3): Vec3 => add(at, { x: -dropRight, y: drop, z: dropAhead }),
		ankle: (at: Vec3, out: number): Vec3 =>
			add(at, { x: out * SADDLE_DROP_POSE.out * k, y: 0, z: 0 }),
		lean: SADDLE_DROP_POSE.lean * k,
		free: SADDLE_DROP_POSE.free * k
	};
}
