/**
 * `?trampose=` (#1016, capture and test only), with `?at=chase` and a tram:
 * the run staged for a screenshot of a train standing at the first station,
 * its doors open.
 *
 * - `inside`: the pilot standing in the -z track's middle car, looking along it.
 * - `outside`: the pilot on the island facing that car's open doors.
 *
 * The machine is parked on the street where the chase starts; the train's
 * doors are opened by setting its time on through its dwell (a negative
 * hold, core/city/trams). Engine-free.
 */
import { heightAbove } from '../gear/gear';
import { lookRotation } from '../mission/sequencer';
import { PARKED } from '../depot/pose';
import type { Run, RunRules } from '../run';
import { PLATFORM_EDGE, platformTop, trackSide, trackZ } from './levels';
import { carSpans, tramState } from './trams';

export type TramPoseKind = 'inside' | 'outside';

/** `?trampose=inside|outside`, or null. */
export function tramPoseKind(search: string): TramPoseKind | null {
	const asked = new URLSearchParams(search).get('trampose')?.trim().toLowerCase();
	return asked === 'inside' || asked === 'outside' ? asked : null;
}

/** Seconds into its dwell the posed train stands: its doors wide open. */
const INTO_DWELL = 2.3;

/** `run` turned into the pose, or null with no tram, no on foot or no ground. */
export function tramPose(run: Run, rules: RunRules, kind: TramPoseKind): Run | null {
	const g = rules.guardian;
	const foot = rules.foot;
	const tram = foot?.tram;
	if (!g || !foot || !tram || !tram.stations.length) return null;
	const { x, z } = run.craft.position;
	const drop = heightAbove(g.ground, { x, y: run.craft.position.y, z });
	if (!Number.isFinite(drop)) return null;
	const craft = {
		position: { x, y: run.craft.position.y - drop + g.tuning.parkFootHeight, z },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	// Track 0's train waits at the first station from the run's start: set on into its dwell.
	const s0 = tramState(tram, 0, run.clock / 1000);
	if (s0.stop !== 0) return null;
	const hold = -(INTO_DWELL - s0.dwell) * 1000;
	const holds: readonly [number, number] = [hold, 0];
	const s = tramState(tram, 0, run.clock / 1000, hold);
	const car = carSpans()[1]!;
	const mid = s.x + (car.a + car.b) / 2;
	const c = trackZ(tram, 0);
	const side = trackSide(0);
	const y = platformTop(tram);
	const pilot =
		kind === 'inside'
			? foot.code.createPilot({ x: mid - 5, y, z: c - 0.6 }, Math.PI / 2 - 0.3)
			: foot.code.createPilot(
					{ x: mid - 1.5, y, z: tram.z + side * (PLATFORM_EDGE - 3.2) },
					side > 0 ? 0.35 : Math.PI - 0.35
				);
	return {
		...run,
		arrival: run.arrival && { ...run.arrival, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: PARKED,
		foot: pilot,
		footBefore: pilot,
		lead: null,
		waves: null,
		tramHolds: holds
	};
}
