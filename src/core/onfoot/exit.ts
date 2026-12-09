/**
 * Getting out of the Veritech and back in (#222). One action each way (G, the
 * pad's B, the Get out / Get in button): out of Guardian or Battloid standing
 * still on its feet, never in flight, mid-transform or on the move; back in
 * from beside the parked machine.
 *
 * The parked machine stays the run's craft, in the run's own form
 * (core/run, #332): it is a solid the pilot walks round, and the pilot climbs
 * back into the form it left.
 */
import type { Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { tuningAt, type GuardianTuning, type ModeState } from '../guardian/mode';
import { heightAbove } from '../gear/gear';
import { rotateVector } from '../math';
import { createPilot, pushClear, type Pilot, type PilotTuning } from './pilot';

/** Slower than this (m/s) the machine counts as standing still. */
export const STILL = 1;
/** How near (m) to the machine's side the pilot must be to climb back in. */
export const BOARD_REACH = 2.5;

/**
 * Whether the pilot may get out: Guardian or Battloid, fully transformed,
 * feet on the ground, standing still. Never the fighter, never in the air.
 */
export function canExit(mode: ModeState | null, craft: FlightState): boolean {
	if (!mode || mode.form === 'fighter' || mode.progress < 1 || !mode.grounded) return false;
	if (mode.form === 'guardian' ? mode.stand > 0 : mode.stand < 1) return false;
	return Math.abs(craft.speed) < STILL;
}

/** The heading of a level craft (radians: 0 faces +z, turning toward +x). */
export function headingOf(craft: FlightState): number {
	const f = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
	return Math.atan2(f.x, f.z);
}

/** Where its soles are. */
export function soleOf(craft: FlightState, mode: ModeState, tuning: GuardianTuning): number {
	return craft.position.y - tuningAt(tuning, mode.stand, mode.park).footHeight;
}

/**
 * The parked machine as the pilot meets it: one box round its legs and body,
 * turned to its heading. Guardian is long and low, Battloid tall and narrow.
 */
export function machineBox(craft: FlightState, mode: ModeState, tuning: GuardianTuning): Box {
	const t = tuningAt(tuning, mode.stand, mode.park);
	const sole = craft.position.y - t.footHeight;
	const top = craft.position.y + 2 + mode.stand;
	const psi = headingOf(craft);
	const half = { x: 2.4, y: (top - sole) / 2, z: 4.2 - 1.8 * mode.stand };
	return {
		center: { x: craft.position.x, y: (sole + top) / 2, z: craft.position.z },
		half,
		orientation: { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) }
	};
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

export interface FootSurroundings {
	near(x: number, z: number, reach: number, y0: number, y1: number): readonly Box[];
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
	const body = machineBox(craft, mode, tuning);
	const c = Math.cos(psi),
		s = Math.sin(psi);
	for (const [lx, lz] of SPOTS) {
		const x = craft.position.x + c * lx + s * lz;
		const z = craft.position.z - s * lx + c * lz;
		const boxes = [...world.near(x, z, 3, sole - 2, sole + pilot.height + 2), body];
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
