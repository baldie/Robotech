/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs, failing first (#1758) */
/**
 * The parked craft on the wire, sent when it changes (#1758): typed stubs,
 * failing first. The real ones follow the test commit.
 */
import type { ParkedCraft, Pose } from './messages';

export const PARKED_AGAIN = 20;

export function sameParked(_a: ParkedCraft | null | undefined, _b: ParkedCraft | null | undefined) {
	return false;
}

export function withoutParked(pose: Pose): Pose {
	return pose;
}

export function withParked(pose: Pose, _parked: ParkedCraft | null | undefined): Pose {
	return pose;
}

export function packParked(k: ParkedCraft): ParkedCraft {
	return k;
}

export function createParkedSender() {
	return {
		wire: (pose: Pose, _due: boolean): Pose => pose,
		reset() {}
	};
}

export function createParkedMemory<K>() {
	return {
		fill: (_key: K, pose: Pose): Pose => pose,
		forget(_key: K) {}
	};
}
