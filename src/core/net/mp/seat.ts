/**
 * The pose a page sends for its own seat (#1607): the body the player is in
 * right now. On foot, `run.craft` is the machine parked where they got out,
 * so the pose is the pilot's; in the seat, the craft's.
 */
import type { FlightState } from '../../flight/model';
import type { Pilot } from '../../onfoot/pilot';
import type { Pose } from './messages';

/** What of the run the seat's pose is read from. */
export interface SeatSource {
	readonly craft: FlightState;
	readonly foot: Pilot | null;
}

export function seatPose(seat: SeatSource, tick: number): Pose {
	const foot = seat.foot;
	if (foot) {
		// The soles, and the body's heading as a turn about up (render/city/pilotView draws it so).
		const { x, y, z } = foot.position;
		const half = foot.facing / 2;
		return { tick, body: 'pilot', x, y, z, qx: 0, qy: Math.sin(half), qz: 0, qw: Math.cos(half) };
	}
	const { position: p, orientation: q } = seat.craft;
	return { tick, body: 'craft', x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
}
