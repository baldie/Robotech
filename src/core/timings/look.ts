/** What is being played, from the run (#3864): the look a stretch of timings is filed under. */
import type { Run } from '../run';
import type { Place, PlayLook } from './part';

export function lookAt(run: Run, place: Place, players: number): PlayLook {
	return { place, body: 'fighter', wave: run ? null : 0, players: -players, near: {} };
}
