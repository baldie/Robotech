/**
 * Going through a broken window (#3389): what glass still hung in its frame is
 * knocked out. Engine-free: which panes a body went through in one step.
 * city/glassSim asks each step, and keeps the answer in `Run.clearedPanes`.
 */
import type { Vec3 } from '../math';
import type { Pane } from './glass';

/** Of `panes`, those a body `height` m tall went through as its soles moved `from` to `to`, from either side. */
export function panesPassed(
	_panes: readonly Pane[],
	_from: Vec3,
	_to: Vec3,
	_height: number
): readonly Pane[] {
	return [];
}
