/**
 * A pilot walked down a list of waypoints (#222): steering straight at each
 * in turn, the way a player holding W and turning the mouse would. For the
 * tests and the headless round trip; nothing in play uses it.
 */
import type { Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import type { FootWorld } from './world';
import { stepPilot, turnBetween, type Pilot, type PilotTuning } from './pilot';

export interface Waypoint {
	readonly x: number;
	readonly z: number;
	/** Close enough, on plan (m). */
	readonly within?: number;
}

export interface Walked {
	readonly pilot: Pilot;
	/** How many waypoints it reached, in order. */
	readonly reached: number;
	/** The lowest the feet went: never under the floor it set out on. */
	readonly lowest: number;
	readonly steps: number;
}

export function walkTo(
	pilot: Pilot,
	path: readonly Waypoint[],
	world: Pick<FootWorld, 'near'>,
	tuning: PilotTuning,
	{ extra = [], seconds = 60 }: { extra?: readonly Box[]; seconds?: number } = {}
): Walked {
	let reached = 0;
	let lowest = pilot.position.y;
	let steps = 0;
	for (; steps < (seconds * 1000) / STEP_MS && reached < path.length; steps++) {
		const w = path[reached]!;
		const p = pilot.position;
		const dx = w.x - p.x,
			dz = w.z - p.z;
		if (Math.hypot(dx, dz) <= (w.within ?? 0.6)) {
			reached++;
			continue;
		}
		const turn = turnBetween(pilot.yaw, Math.atan2(dx, dz));
		const boxes = [...world.near(p.x, p.z, 2.5, p.y - 3, p.y + tuning.height + 3), ...extra];
		pilot = stepPilot(
			pilot,
			{ forward: 1, right: 0, turn, tilt: 0, sprint: false },
			STEP_MS,
			tuning,
			boxes
		).pilot;
		lowest = Math.min(lowest, pilot.position.y);
	}
	return { pilot, reached, lowest, steps };
}

/**
 * The way up one flight of a building's open stair (#533), as a player walks
 * it: from the spine in front of the stair (`door`), along it to the landing
 * at the flight's foot, up the flight, and on onto the landing past its head.
 */
export function upFlight(
	door: readonly [number, number],
	f: { readonly from: readonly [number, number]; readonly to: readonly [number, number] }
): Waypoint[] {
	const l = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
	const u = [(f.to[0] - f.from[0]) / l, (f.to[1] - f.from[1]) / l] as const;
	const v = [door[0] - f.from[0], door[1] - f.from[1]] as const;
	const along = v[0] * u[0] + v[1] * u[1];
	// Out from the flight's line to the spine's.
	const perp = [v[0] - u[0] * along, v[1] - u[1] * along] as const;
	const landing = { x: f.from[0] - u[0] * 0.8, z: f.from[1] - u[1] * 0.8 };
	return [
		{ x: door[0], z: door[1] },
		{ x: landing.x + perp[0], z: landing.z + perp[1] },
		landing,
		{ x: f.from[0], z: f.from[1] },
		{ x: f.to[0], z: f.to[1] },
		{ x: f.to[0] + u[0] * 0.8, z: f.to[1] + u[1] * 0.8 }
	];
}
