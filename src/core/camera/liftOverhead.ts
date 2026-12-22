/**
 * The camera on the U.N. Spacy hangar's lift (#2419). David: "Keep the
 * Veritech in view throughout the ride between the depot and bunker. The
 * current camera can catch on the sides of the lift shaft."
 *
 * As the deck leaves a stop the camera eases up to directly above the
 * machine, looking straight down, the machine's nose at the top of the frame,
 * and rides with it down or up the shaft's middle, clear of its walls; over the
 * last of the travel it eases back to the chase seat, which has the controls
 * again once the deck stops at either end.
 *
 * Engine-free and pure: the weight comes from the lift's own record (its deck
 * and ride, stepped on the fixed tick), the eye from where the machine is drawn.
 * Sizes and pace are guesses, not yet seen by David.
 */
import type { Quat, Vec3 } from '../math';
import { rotateVector } from '../math';
import type { SpacyLift } from '../spacy/lift';
import { lookRotation } from '../mission/sequencer';
import type { ChaseView } from './chase';

export const LIFT_CAM = {
	/**
	 * The eye this far (m) over the machine's pivot. A Guardian is 9 m tall
	 * (Canon.md) and the deck 12 to 14 m a side: from here the whole deck and
	 * a band of the shaft round it fill the frame.
	 */
	height: 24,
	/** The share of the travel (0..1) the camera takes to ease in, and again to ease out before the stop. */
	ease: 0.1
} as const;

const smooth = (k: number) => k * k * (3 - 2 * k);

/**
 * How far the camera is overhead (0 the chase seat, 1 overhead): 0 with the
 * deck at a stop (the up ride waiting under its door too), easing in over the
 * travel's first `ease` and out over its last.
 */
export function liftOverheadWeight(lift: SpacyLift | null | undefined, t = LIFT_CAM): number {
	if (!lift?.ride) return 0;
	const gone = lift.ride === 'down' ? lift.deck : 1 - lift.deck;
	const k = Math.min(gone, 1 - gone) / t.ease;
	return smooth(Math.min(1, Math.max(0, k)));
}

/** The view straight down on the machine at `at`, its nose (from `orientation`) at the top of the frame. */
export function overheadView(at: Vec3, orientation: Quat, t = LIFT_CAM): ChaseView {
	const f = rotateVector(orientation, { x: 0, y: 0, z: 1 });
	const n = Math.hypot(f.x, f.z);
	const up = n > 1e-6 ? { x: f.x / n, y: 0, z: f.z / n } : { x: 0, y: 0, z: 1 };
	return {
		eye: { x: at.x, y: at.y + t.height, z: at.z },
		target: { ...at },
		up,
		boomOrientation: lookRotation({ x: 0, y: -1, z: 0 }),
		pivot: { ...at }
	};
}

const mix = (a: Vec3, b: Vec3, w: number): Vec3 => ({
	x: a.x + (b.x - a.x) * w,
	y: a.y + (b.y - a.y) * w,
	z: a.z + (b.z - a.z) * w
});

/**
 * `chase` drawn `w` of the way to the overhead view (`liftOverheadWeight`).
 * 0 is `chase` as it is, so the chase seat's own state is never touched and
 * it takes over where it left off at the stop.
 */
export function liftOverhead<V extends ChaseView>(
	chase: V,
	at: Vec3,
	orientation: Quat,
	w: number,
	t = LIFT_CAM
): V {
	if (!(w > 0)) return chase;
	const top = overheadView(at, orientation, t);
	if (w >= 1) return { ...chase, ...top };
	const up = mix(chase.up, top.up, w);
	const n = Math.hypot(up.x, up.y, up.z);
	return {
		...chase,
		eye: mix(chase.eye, top.eye, w),
		target: mix(chase.target, top.target, w),
		up: n > 1e-6 ? { x: up.x / n, y: up.y / n, z: up.z / n } : top.up,
		pivot: mix(chase.pivot ?? chase.target, at, w)
	};
}
