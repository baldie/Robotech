import { arrivalOver } from '../arrival/arrival';
import type { Run } from '../run';
import type { CameraZoom } from './zoom';

/**
 * Whether the run is in live gameplay where the player's camera zoom applies (#3396, #4584).
 * Stub mirroring main.ts's pre-fix `!run.intro` check for the test-first commit.
 */
export function zoomLive(
	run: Pick<Run, 'intro' | 'arrival' | 'doors' | 'autopilot' | 'mission'>
): boolean {
	if (run.intro || !arrivalOver(run.arrival)) return false;
	if (run.doors && (run.autopilot || run.mission.phase === 'ended')) return false;
	return true;
}

/** The player's zoom when live, or undefined during intros, arrivals and door holds (#3396, #4584). */
export function liveCameraZoomOf(
	run: Pick<Run, 'intro' | 'arrival' | 'doors' | 'autopilot' | 'mission'>,
	zoom: CameraZoom
): CameraZoom | undefined {
	return zoomLive(run) ? zoom : undefined;
}
