/**
 * Going through a broken window (#3389): what glass still hung in its frame is
 * knocked out. Engine-free: which panes a body went through in one step.
 * city/glassSim asks each step, and keeps the answer in `Run.clearedPanes`.
 */
import type { Vec3 } from '../math';
import type { Pane } from './glass';

/** Further than this (m) in one step and nobody walked, jumped or fell it: they were put down elsewhere. */
const LEAP = 3;

/**
 * Of `panes`, those a body `height` m tall went through as its soles moved
 * `from` to `to`, from either side: its middle crossed the glass's plane
 * inside the glass. Coming up to a window, or going by it, never does.
 */
export function panesPassed(
	panes: readonly Pane[],
	from: Vec3,
	to: Vec3,
	height: number
): readonly Pane[] {
	const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
	if (Math.hypot(dx, dy, dz) > LEAP) return [];
	return panes.filter((p) => {
		const [ox, oz] = p.out;
		const was = (from.x - p.x) * ox + (from.z - p.z) * oz;
		const now = (to.x - p.x) * ox + (to.z - p.z) * oz;
		// On the glass itself counts as the street's side, so a step that ends there crosses once.
		if (was >= 0 === now >= 0) return false;
		const t = was / (was - now);
		const along = (from.x + dx * t - p.x) * p.along[0] + (from.z + dz * t - p.z) * p.along[1];
		const up = from.y + dy * t + height / 2 - p.y;
		return Math.abs(along) <= p.width / 2 && Math.abs(up) <= p.height / 2;
	});
}
