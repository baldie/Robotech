/**
 * The lift's floor buttons (#577), engine-free. David: "the elevator buttons
 * should sit on the wall when inside of the elevator. the player will click
 * the number by pointing their reticle at it. this is because there is no
 * mouse when on-foot." So the floor grid (#465, #514, kept as it looked) is a
 * panel on the car's own wall, beside the doors on the rider's right, a
 * button for every floor and the roof: the street's row at the bottom, the
 * roof's at the top, each row from its lowest on the left. The reticle (the
 * screen's middle, the camera's line) picks the button it rests on; the use
 * press rides there. Only in the car, with it stopped (#571).
 */
import { CORE_WALL } from './interior';
import type { Lift } from './lifts';
import type { XZ } from './stairFrame';

/** The panel's buttons (m): their pitch, the face of each within it, and where the panel sits. */
export const LIFT_BUTTONS = {
	/** Rows at most: taller towers spread into more columns. */
	rows: 9,
	/** Centre to centre, both ways. */
	pitch: 0.12,
	/** A button's face, inside its pitch. */
	face: 0.1,
	/** The panel's foot over the car's floor. */
	foot: 0.95,
	/** Between the doorway's edge and the panel. */
	gap: 0.15,
	/** Proud of the wall's inner face. */
	proud: 0.01
} as const;

/** As few columns as keep the panel to LIFT_BUTTONS.rows rows, never fewer than 2. */
export function buttonColumns(n: number): number {
	return Math.max(2, Math.ceil(n / LIFT_BUTTONS.rows));
}

/** A lift's panel on one stop's floor, in the world. */
export interface ButtonPanel {
	/** How many buttons: the lift's stops. */
	readonly n: number;
	readonly cols: number;
	readonly rows: number;
	/** The panel's middle. */
	readonly centre: readonly [number, number, number];
	/** Along the wall, to the rider's right as they face it (unit, on plan). */
	readonly right: XZ;
	/** Out of the wall, into the car (unit, on plan). */
	readonly normal: XZ;
	readonly width: number;
	readonly height: number;
}

/** The panel on the car's wall at stop `at`'s floor, or with the car's floor at `y` as it rides (#634). */
export function buttonPanel(lift: Lift, at: number, y = lift.stops[at]!.y): ButtonPanel {
	const s = lift.stops[at]!;
	const n = lift.stops.length;
	const cols = buttonColumns(n);
	const rows = Math.ceil(n / cols);
	const width = cols * LIFT_BUTTONS.pitch,
		height = rows * LIFT_BUTTONS.pitch;
	const [ox, oz] = s.door.out;
	// Facing the wall from inside, the rider looks along `out`: their right is it turned a right angle.
	const right: XZ = [oz, -ox];
	const mx = (s.door.a[0] + s.door.b[0]) / 2,
		mz = (s.door.a[1] + s.door.b[1]) / 2;
	const along = Math.hypot(s.door.b[0] - s.door.a[0], s.door.b[1] - s.door.a[1]) / 2;
	const side = along + LIFT_BUTTONS.gap + width / 2;
	const back = CORE_WALL + LIFT_BUTTONS.proud;
	return {
		n,
		cols,
		rows,
		centre: [
			mx + right[0] * side - ox * back,
			y + LIFT_BUTTONS.foot + height / 2,
			mz + right[1] * side - oz * back
		],
		right,
		normal: [-ox, -oz],
		width,
		height
	};
}

/** Button `i`'s cell: its column from the left and row from the bottom. */
export function buttonCell(i: number, cols: number): { col: number; row: number } {
	return { col: i % cols, row: Math.floor(i / cols) };
}

/** Button `i`'s middle, in the world. */
export function buttonCentre(p: ButtonPanel, i: number): [number, number, number] {
	const { col, row } = buttonCell(i, p.cols);
	const u = -p.width / 2 + (col + 0.5) * LIFT_BUTTONS.pitch;
	const v = -p.height / 2 + (row + 0.5) * LIFT_BUTTONS.pitch;
	return [p.centre[0] + p.right[0] * u, p.centre[1] + v, p.centre[2] + p.right[1] * u];
}

/**
 * The button the line from `eye` along `dir` (the reticle) rests on, or -1:
 * it must come at the panel's face from the front. A button takes its whole
 * cell, so the gaps between them never miss.
 */
export function aimedButton(
	p: ButtonPanel,
	eye: { readonly x: number; readonly y: number; readonly z: number },
	dir: { readonly x: number; readonly y: number; readonly z: number }
): number {
	const [nx, nz] = p.normal;
	const facing = dir.x * nx + dir.z * nz;
	if (facing >= -1e-6) return -1;
	const t = ((p.centre[0] - eye.x) * nx + (p.centre[2] - eye.z) * nz) / facing;
	if (t <= 0) return -1;
	const hx = eye.x + dir.x * t - p.centre[0],
		hy = eye.y + dir.y * t - p.centre[1],
		hz = eye.z + dir.z * t - p.centre[2];
	const u = hx * p.right[0] + hz * p.right[1] + p.width / 2;
	const v = hy + p.height / 2;
	if (u < 0 || u >= p.width || v < 0 || v >= p.height) return -1;
	const i = Math.floor(v / LIFT_BUTTONS.pitch) * p.cols + Math.floor(u / LIFT_BUTTONS.pitch);
	return i < p.n ? i : -1;
}
