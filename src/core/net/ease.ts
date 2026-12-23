/** Stub (#2432): a correction as it is drawn. */
import type { FlightState } from '../flight/model';
import type { Vec3 } from '../math';
import type { Ease } from './predict';

export function easePose(pose: FlightState, _ease: Ease | null): FlightState {
	return pose;
}
export function easePilot<P extends { readonly position: Vec3; readonly facing: number }>(
	pilot: P,
	_ease: Ease | null
): P {
	return pilot;
}
