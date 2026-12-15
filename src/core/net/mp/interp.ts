/**
 * Drawing another seat's craft (#1556, spec section 10): its poses arrive in
 * bursts, late and jittered; it is drawn 100 ms behind the newest, in its
 * sender's own ticks, so the motion between poses is interpolated rather
 * than guessed. When the poses run dry (a stall) it holds the newest, never
 * extrapolating, and afterwards plays a little fast until it is 100 ms behind
 * again: continuous, and converging.
 */
import type { Pose } from './messages';

export interface PoseTrack {
	push(pose: Pose): void;
	/** The pose to draw at render time `atMs`; null before any pose. */
	sample(atMs: number): Pose | null;
}

export interface TrackOptions {
	/** How far behind the newest pose it draws (100 ms). */
	readonly delayMs?: number;
}

export function createPoseTrack(options: TrackOptions = {}): PoseTrack {
	// Stub (#1556, test first).
	void options;
	return { push() {}, sample: () => null };
}
