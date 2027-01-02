/**
 * The pilot sat in a car (#1333), as the pilot's view poses them: the local
 * pilot's (footStage) and another player's (render/mp/remotePilot, #2489).
 */
import { reared, type CarTilt } from '../../core/drive';
import { multiply, rotateVector } from '../../core/math';
import type { PilotTuning } from '../../core/onfoot/pilot';
import type { WheelSpot } from '../../core/onfoot/pilotRig';
import type { PilotPose } from './pilotView';

/** The seat the pilot sits in (#1333): which, and where in the car's frame (core/drive seatSpot). */
export interface CarSeatPose {
	readonly seat: 'driver' | 'passenger';
	readonly right: number;
	readonly up: number;
	readonly ahead: number;
	/** The steering wheel's centre from there (#2461): where the driver's hands go. */
	readonly wheel?: WheelSpot;
	/** In a saddle (#2894): the hips this far over the pose's floor, the road (pilotRig ASTRIDE). Absent: in a car. */
	readonly astride?: number;
	/** How the car's body stands as drawn, a wreck's too (#2461, #2568, driveView `stance`): the pilot tips with it. Absent: level. */
	readonly tilt?: CarTilt | undefined;
	/** The car is drawn with its rider (#2910, driveView `rides`): the pilot's own model is not. */
	readonly hidden?: boolean;
	/** How far the Cyclone has folded into armour (#2915), and its legs: the camera goes to its shoulder. Absent: a motorcycle, or a car. */
	readonly armour?:
		| {
				readonly k: number;
				readonly legs: PilotTuning;
				/** Off the ground (#3299): the camera stands back. */
				readonly air?: boolean;
				/** 0..1: how far back the shoulder camera has eased in a jump, stepped in core (#4578). Absent: eased here from `air`. */
				readonly aloft?: number;
		  }
		| undefined;
}

/** The pilot sat in the car (#1333): the seat's spot turned as the car's body is about its middle (x, y, z). */
export function seatedPose(
	x: number,
	y: number,
	z: number,
	facing: number,
	seat: CarSeatPose
): PilotPose {
	const pitch = seat.tilt?.pitch ?? 0,
		roll = seat.tilt?.roll ?? 0;
	// As kitFrame instanceMatrix turns the car: rolled, then pitched, then to its heading,
	// whose right is (cos, -sin) and nose (sin, cos) (core/drive carDistance's frame).
	const level = multiply(
		{ x: 0, y: Math.sin(facing / 2), z: 0, w: Math.cos(facing / 2) },
		multiply(
			{ x: Math.sin(pitch / 2), y: 0, z: 0, w: Math.cos(pitch / 2) },
			{ x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) }
		)
	);
	// On the Cyclone with a wheel up (#3235), up with it.
	const { turn, shift } = reared(level, seat.tilt?.wheelie ?? 0);
	const at = rotateVector(turn, { x: seat.right, y: seat.up, z: seat.ahead });
	return {
		x: x + shift.x + at.x,
		y: y + (seat.tilt?.lift ?? 0) + shift.y + at.y,
		z: z + shift.z + at.z,
		facing,
		turn,
		stride: 0,
		gait: 0,
		seat: seat.seat,
		...(seat.wheel ? { wheel: seat.wheel } : {}),
		...(seat.astride !== undefined ? { astride: seat.astride } : {})
	};
}
