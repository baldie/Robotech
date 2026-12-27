/**
 * The opening on Earth (#2913) on the page: the camera while it holds the
 * player, and the light of the Invid's eye. Render only reads the run's own
 * record of it (core/earth/opening). Fetched only for a run that has one, so
 * Macross City and a first visit download none of it.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../core/camera/chase';
import { gazeAt, openingView } from '../core/earth/opening';
import { rideView } from '../core/earth/ride';
import { STEP_MS } from '../core/loop';
import { sub, type Vec3 } from '../core/math';
import { lookRotation } from '../core/mission/sequencer';
import type { Run } from '../core/run';
import { createGazeView } from './city/gazeView';

/** The ride's eye (#2914), as far into the player's own as it has got; null off it. */
function rideNow(run: Run, alpha: number, seat: ChaseView | null) {
	const o = run.opening;
	if (o?.phase !== 'ride') return null;
	// What it follows is drawn between its last two steps, so it is too.
	const v = rideView(o.ms, alpha, o.floor ?? 0);
	const k = seat ? v.own : 0;
	const mix = (a: Vec3, b: Vec3 = a): Vec3 => ({
		x: a.x + (b.x - a.x) * k,
		y: a.y + (b.y - a.y) * k,
		z: a.z + (b.z - a.z) * k
	});
	return { eye: mix(v.eye, seat?.eye), target: mix(v.target, seat?.target), near: null };
}

export function wireOpening(scene: Scene) {
	const gaze = createGazeView(scene);
	return {
		/**
		 * The eye that draws while it holds the player, `alpha` of the way through the step; `near`
		 * its lens's near plane, null for the usual. `own` is the player's own, which the ride's
		 * (#2914) has become by its end.
		 */
		view(
			run: Run,
			alpha: number,
			own: ChaseView | null
		): { shot: ChaseView; near: number | null } | null {
			const v = rideNow(run, alpha, own) ?? openingView(run.opening, alpha * STEP_MS);
			if (!v) return null;
			const { eye, target, near } = v;
			const up = { x: 0, y: 1, z: 0 };
			return { shot: { eye, target, up, boomOrientation: lookRotation(sub(target, eye)) }, near };
		},
		frame(run: Run, alpha: number) {
			gaze.frame(gazeAt(run.opening, alpha * STEP_MS));
		}
	};
}
