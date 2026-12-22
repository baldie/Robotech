/**
 * The pilot sat in a car (#1333), as the pilot's view poses them: the local
 * pilot's (footStage) and another player's (render/mp/remotePilot, #2489).
 */
import type { PilotPose } from './pilotView';

/** The seat the pilot sits in (#1333): which, and where in the car's frame (core/drive seatSpot). */
export interface CarSeatPose {
	readonly seat: 'driver' | 'passenger';
	readonly right: number;
	readonly up: number;
	readonly ahead: number;
}

/** The pilot sat in the car (#1333): the seat's spot turned to the car's heading from its middle (x, y, z). */
export function seatedPose(
	x: number,
	y: number,
	z: number,
	facing: number,
	seat: CarSeatPose
): PilotPose {
	// The car's right is (cos, -sin), its nose (sin, cos): core/drive carDistance's frame.
	const c = Math.cos(facing),
		s = Math.sin(facing);
	return {
		x: x + c * seat.right + s * seat.ahead,
		y: y + seat.up,
		z: z - s * seat.right + c * seat.ahead,
		facing,
		stride: 0,
		gait: 0,
		seat: seat.seat
	};
}
