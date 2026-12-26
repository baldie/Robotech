/**
 * The opening on Earth (#2913) on the page: the camera while it holds the
 * player, and the light of the Invid's eye. Render only reads the run's own
 * record of it (core/earth/opening). Fetched only for a run that has one, so
 * Macross City and a first visit download none of it.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../core/camera/chase';
import { gazeAt, openingView } from '../core/earth/opening';
import { STEP_MS } from '../core/loop';
import { sub } from '../core/math';
import { lookRotation } from '../core/mission/sequencer';
import type { Run } from '../core/run';
import { createGazeView } from './city/gazeView';

export function wireOpening(scene: Scene) {
	const gaze = createGazeView(scene);
	return {
		/** The eye that draws while it holds the player, `alpha` of the way through the step; `near` its lens's near plane, null for the usual. */
		view(run: Run, alpha: number): { shot: ChaseView; near: number | null } | null {
			const v = openingView(run.opening, alpha * STEP_MS);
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
