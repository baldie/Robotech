/**
 * The camera behind a driven car (#810): a chase seat low behind and above
 * the car, along the look. The look is free (#1496): it stays where the mouse
 * put it off the car's nose and turns with the car (drive/drive `seatedPilot`). A wall between the car and the eye pulls
 * it in, as the shoulder camera's boom (core/onfoot/camera). The numbers are
 * pacing guesses, not yet seen by David.
 *
 * Engine-free.
 */
import { CAMERA_ZOOM, fpOf, type CameraZoom } from '../camera/zoom';
import type { Box } from '../collision/proxy';
import { approach } from '../math';
import { blendViews, boomClear, type FootView } from '../onfoot/camera';
import type { Pilot } from '../onfoot/pilot';

export interface DriveCamera {
	readonly back: number;
	readonly up: number;
	readonly root: number;
	readonly aim: number;
	readonly aimUp: number;
	readonly lag: number;
	readonly clear: number;
	readonly tilt: { readonly down: number; readonly up: number };
}

export const DRIVE_CAMERA: DriveCamera = {
	/** Metres behind the car's middle along the look. */
	back: 7,
	/** Metres over the street the eye sits. */
	up: 2.9,
	/** The boom's root over the car's middle (m): a roof's height. */
	root: 1.5,
	/** How far ahead the eye aims (m), and how high (m). */
	aim: 12,
	aimUp: 1.1,
	/** Seconds for the eye's height to follow a kerb or a ramp. */
	lag: 0.15,
	/** The eye keeps this far (m) off a wall. */
	clear: 0.25,
	/**
	 * The look's pitch as the boom's tilt (#1496): looking down lifts the eye
	 * up to `down` (the eye rises half the boom per unit); looking up lowers it
	 * to `up`, past which the aim lifts instead, so the whole on-foot pitch
	 * range does something.
	 */
	tilt: { down: 1.2, up: -0.3 }
};

/** Behind the Cyclone (#2894): closer and lower, as it is a quarter of a car's size and the ground should rush. */
export const BIKE_CAMERA: DriveCamera = { ...DRIVE_CAMERA, back: 4.6, up: 2.1 };

/** First-person eye heights over the street for a car driver/passenger and Cyclone rider (#3396). Taste guess (pacing, Taste.md). */
export const DRIVE_FIRST_PERSON = { carUp: 1.35, bikeUp: 1.45 } as const;

/** Closest third-person camera behind a car (#3396): clears a tall van's rear doors and roof before switching to first person. Taste guess (pacing, Taste.md). */
export const CAR_MIN_ZOOM = { back: 5, up: 2.6 } as const;

/** Optional seat placement in the vehicle's frame, for first-person car views (#3396). */
export interface DriveSeat {
	readonly right: number;
	readonly ahead: number;
	readonly astride?: number;
}

/** The boom's length and the eye's height over the street, level, at `zoom`. */
function boomOf(c: DriveCamera, isCar: boolean, scale: number): { back: number; up: number } {
	if (isCar && scale < CAMERA_ZOOM.default) {
		const k = (scale - CAMERA_ZOOM.min) / (CAMERA_ZOOM.default - CAMERA_ZOOM.min);
		return {
			back: CAR_MIN_ZOOM.back + (c.back - CAR_MIN_ZOOM.back) * k,
			up: CAR_MIN_ZOOM.up + (c.up - CAR_MIN_ZOOM.up) * k
		};
	}
	return { back: c.back * scale, up: c.root + (c.up - c.root) * scale };
}

/**
 * How far from the car's middle `driveCamera`'s boom may go (m), its clearance
 * with it: across the ground, and up. As core/onfoot/camera `footReach` (#3396).
 */
export function driveReach(c: DriveCamera, zoom?: CameraZoom) {
	const { back, up } = boomOf(c, c === DRIVE_CAMERA, zoom?.scale ?? 1);
	return { reach: back + c.clear, up: up + c.tilt.down * back * 0.5 + c.clear };
}

/** The camera this frame: `pilot` sits in the car where it is between steps. */
export function driveCamera(
	pilot: Pilot,
	previous: FootView | null,
	dtMs: number,
	boxes: readonly Box[],
	c: DriveCamera = DRIVE_CAMERA,
	zoom?: CameraZoom,
	seat?: DriveSeat
): FootView {
	const { x, z } = pilot.position;
	const floor = previous
		? approach(previous.floor, pilot.position.y, dtMs, c.lag)
		: pilot.position.y;
	const fp = fpOf(zoom);
	const firstView = (): FootView => {
		const bike = seat ? seat.astride !== undefined : c === BIKE_CAMERA;
		let ex = x;
		let ez = z;
		if (!bike && seat) {
			const s = Math.sin(pilot.facing);
			const co = Math.cos(pilot.facing);
			ex += co * seat.right + s * seat.ahead;
			ez += -s * seat.right + co * seat.ahead;
		}
		const eye = {
			x: ex,
			y: floor + (bike ? DRIVE_FIRST_PERSON.bikeUp : DRIVE_FIRST_PERSON.carUp),
			z: ez
		};
		const cp = Math.cos(pilot.pitch);
		const dir = {
			x: Math.sin(pilot.yaw) * cp,
			y: Math.sin(pilot.pitch),
			z: Math.cos(pilot.yaw) * cp
		};
		return {
			eye,
			target: {
				x: eye.x + dir.x * c.aim,
				y: eye.y + dir.y * c.aim,
				z: eye.z + dir.z * c.aim
			},
			up: { x: 0, y: 1, z: 0 },
			boomOrientation: { x: 0, y: 0, z: 0, w: 1 },
			pivot: eye,
			floor
		};
	};
	if (fp >= 1) return firstView();
	// Along the look, tilted by it: the eye rises as the look goes down, and
	// once it is as low as it goes, the aim lifts as the look goes up (#1496).
	const lean = -pilot.pitch - 0.12;
	const tilt = Math.max(c.tilt.up, Math.min(c.tilt.down, lean));
	const lift = Math.tan(Math.min(1.3, Math.max(0, c.tilt.up - lean))) * c.aim;
	const dx = Math.sin(pilot.yaw),
		dz = Math.cos(pilot.yaw);
	const isCar = seat ? seat.astride === undefined : c === DRIVE_CAMERA;
	const { back, up } = boomOf(c, isCar, zoom?.scale ?? 1);
	const from = { x, y: floor + c.root, z };
	const want = {
		x: x - dx * back,
		y: floor + up + tilt * back * 0.5,
		z: z - dz * back
	};
	const t = boomClear(from, want, boxes, c.clear);
	const eye = {
		x: from.x + (want.x - from.x) * t,
		y: Math.max(floor + 0.5, from.y + (want.y - from.y) * t),
		z: from.z + (want.z - from.z) * t
	};
	const third: FootView = {
		eye,
		target: { x: x + dx * c.aim, y: floor + c.aimUp + lift, z: z + dz * c.aim },
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: 0, y: 0, z: 0, w: 1 },
		pivot: from,
		floor
	};
	if (fp <= 0) return third;
	return blendViews(third, firstView(), fp);
}
