/**
 * `?shotpilot=` (#1315, capture and test only; `sim`): the pilot out on foot at
 * a spot, looking along `yaw`, the Veritech parked on the street below where
 * it was, for `npm run shot`: a room's inside from the pilot's eyes, the
 * bunker's stair. The page finds the spot (core/city/shotSpots) and stages it
 * on the new run as plain numbers (core/net/start); `stepRun` does the rest.
 * Engine-free.
 */
import { PARKED } from '../depot/pose';
import { heightAbove } from '../gear/gear';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import type { Run, RunRules } from '../run';

/** `run` with the pilot at `at` (soles) facing `yaw` (radians, 0 = +z); the same run where it cannot. */
export function placePilot(run: Run, rules: RunRules, at: Vec3, yaw: number): Run {
	const g = rules.guardian;
	const foot = rules.foot;
	if (!g || !foot) return run;
	if (run.noMachine) {
		const pilot = foot.code.createPilot(at, yaw);
		// Off the Cyclone, if the run opened riding (#2906): it stands where it was.
		const out: { -readonly [K in keyof Run]: Run[K] } = { ...run, foot: pilot, footBefore: pilot };
		delete out.drive;
		return out;
	}
	const { x, z } = run.craft.position;
	const drop = heightAbove(g.ground, { x, y: run.craft.position.y, z });
	if (!Number.isFinite(drop)) return run;
	const craft = {
		position: { x, y: run.craft.position.y - drop + g.tuning.parkFootHeight, z },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	const pilot = foot.code.createPilot(at, yaw);
	return {
		...run,
		arrival: run.arrival && { ...run.arrival, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: PARKED,
		foot: pilot,
		footBefore: pilot
	};
}
