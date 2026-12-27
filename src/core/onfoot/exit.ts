/**
 * Getting out of the Veritech and back in (#222). One action each way (G, the
 * pad's B, the Get out / Get in button): out of Guardian or Battloid standing
 * still on its feet, never in flight, mid-transform or on the move; back in
 * from beside the parked machine.
 *
 * The parked machine stays the run's craft, in the run's own form
 * (core/run, #332): solids fitted to it the pilot walks round, under its
 * nose and between its legs (./shape, #523), and the pilot climbs back into
 * the form it left.
 */
import type { Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { tuningAt, type GuardianTuning, type ModeState } from '../guardian/mode';
import { heightAbove } from '../gear/gear';
import { rotateVector } from '../math';
import { wheelHeight } from '../spare/takeoff';
import { headingOf, machineBox, machineSolids, wheeledFighter } from './shape';
import { createPilot, pushClear, type Pilot, type PilotTuning } from './pilot';

export { headingOf, machineBox, machineSolids };

/** Slower than this (m/s) the machine counts as standing still. */
export const STILL = 1;
/** How near (m) to the machine's side the pilot must be to climb back in. */
export const BOARD_REACH = 2.5;

/**
 * Whether the pilot may get out: Guardian or Battloid, fully transformed,
 * feet on the ground, standing still; or a Fighter landed on its wheels
 * (`wheels`) and stopped (#2107). Never in flight or mid-transform.
 */
export function canExit(mode: ModeState | null, craft: FlightState, wheels = false): boolean {
	if (!mode) return false;
	if (wheeledFighter(mode)) {
		if (!wheels) return false;
		return Math.abs(craft.speed) < STILL && Math.abs(mode.side ?? 0) < STILL;
	}
	if (mode.form === 'fighter' || mode.progress < 1 || !mode.grounded) return false;
	if (mode.form === 'guardian' ? mode.stand > 0 : mode.stand < 1) return false;
	// Down on its knee (#689, #1108): it stands up before the pilot climbs out.
	if (mode.cover || (mode.crouch ?? 0) > 0) return false;
	return Math.abs(craft.speed) < STILL && Math.abs(mode.side ?? 0) < STILL;
}

/** Where its soles (or its tyres, for a wheeled Fighter, #2107) meet the ground. */
export function soleOf(craft: FlightState, mode: ModeState, tuning: GuardianTuning): number {
	return (
		craft.position.y -
		(wheeledFighter(mode)
			? wheelHeight(craft.orientation)
			: tuningAt(tuning, mode.stand, mode.park).footHeight)
	);
}

/** Where on plan (in the machine's own frame, metres) the pilot is set down, best first: its left, its right, then round. */
const SPOTS: readonly [number, number][] = [
	[-4.4, 0.5],
	[4.4, 0.5],
	[-4.4, -2.5],
	[4.4, -2.5],
	[0, -7],
	[0, 7],
	[-6, 4],
	[6, 4]
];

/** Beside the wheeled Fighter's narrower, longer fuselage (`WHEELED_BODY`, 3.6 × 14.2 m, #2107), within `BOARD_REACH`. */
const WHEELED_SPOTS: readonly [number, number][] = [
	[-3.8, 0.5],
	[3.8, 0.5],
	[-3.8, -2.5],
	[3.8, -2.5],
	[0, -8.8],
	[0, 8.8],
	[-3.8, 5],
	[3.8, 5]
];

export interface FootSurroundings {
	near(x: number, z: number, reach: number, y0: number, y1: number): readonly Box[];
	/**
	 * The doorways between rooms near (x, z), closed to the shoulder camera only
	 * (#3288, ./camera): the pilot walks through them. Absent: none.
	 */
	doorways?(x: number, z: number): readonly Box[];
}

/**
 * The pilot, set down beside the machine facing the way it faces, so the
 * camera starts behind them looking where the machine looked. Null if there is
 * nowhere clear to stand: then the pilot stays in.
 */
export function exitPilot(
	craft: FlightState,
	mode: ModeState,
	tuning: GuardianTuning,
	pilot: PilotTuning,
	world: FootSurroundings
): Pilot | null {
	const psi = headingOf(craft);
	const sole = soleOf(craft, mode, tuning);
	const body = machineSolids(craft, mode, tuning);
	const spots = wheeledFighter(mode) ? WHEELED_SPOTS : SPOTS;
	const c = Math.cos(psi),
		s = Math.sin(psi);
	for (const [lx, lz] of spots) {
		const x = craft.position.x + c * lx + s * lz;
		const z = craft.position.z - s * lx + c * lz;
		const boxes = [...world.near(x, z, 3, sole - 2, sole + pilot.height + 2), ...body];
		// Ground within a step of the machine's soles.
		const probe = { x, y: sole + pilot.stepUp, z };
		const ground = probe.y - heightAbove(boxes, probe);
		if (!Number.isFinite(ground) || Math.abs(ground - sole) > pilot.stepUp) continue;
		const p = { x, z };
		pushClear(boxes, p, ground + pilot.stepUp, ground + pilot.headroom, pilot.radius);
		if (Math.hypot(p.x - x, p.z - z) > 1e-6) continue;
		return createPilot({ x, y: ground, z }, psi);
	}
	return null;
}

/** Whether the pilot is beside the machine: within reach of its side and about level with its soles. */
export function canBoard(
	pilot: Pilot,
	craft: FlightState,
	mode: ModeState,
	tuning: GuardianTuning
): boolean {
	const body = machineBox(craft, mode, tuning);
	const sole = body.center.y - body.half.y;
	if (Math.abs(pilot.position.y - sole) > 2.5) return false;
	const q = body.orientation;
	const local = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{ x: pilot.position.x - body.center.x, y: 0, z: pilot.position.z - body.center.z }
	);
	const dx = Math.max(0, Math.abs(local.x) - body.half.x);
	const dz = Math.max(0, Math.abs(local.z) - body.half.z);
	return Math.hypot(dx, dz) <= BOARD_REACH;
}
