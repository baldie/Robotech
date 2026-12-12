/**
 * `?repairpose=1` (#754, capture, test and debug only): the chase start, but
 * the Veritech parked in Guardian on the street under it, the pilot out
 * beside it with a toolkit in hand and one hull hit to mend: the moment the
 * hold can repair. Lets a headless check press the real keys on the real
 * built game, and a capture show the radial, without the walk to a depot.
 * The foes are left out, so nothing shoots the pilot during the hold.
 * Never the way a player reaches repair: that is Options > Experimental > Repair.
 *
 * `?repairpose=tape` (#918): the same, with Minmei's tape in the pilot's hand
 * instead of the kit, to see the tape held and to drop it.
 */
import { heightAbove } from '../gear/gear';
import { lookRotation } from '../mission/sequencer';
import type { ModeState } from '../guardian/mode';
import type { Run, RunRules } from '../run';

export function wantsRepairPose(search: string): boolean {
	return repairPoseHolds(search) !== null;
}

/** What the pose puts in the pilot's hand: `1` the kit, `tape` Minmei's tape (#918); null for no pose. */
export function repairPoseHolds(search: string): 'kit' | 'tape' | null {
	const word = new URLSearchParams(search).get('repairpose')?.trim().toLowerCase();
	return word === '1' ? 'kit' : word === 'tape' ? 'tape' : null;
}

/** Guardian standing parked on its feet, canopy open: as it is with the pilot out. */
const PARKED: ModeState = {
	form: 'guardian',
	progress: 1,
	stand: 0,
	vy: 0,
	grounded: true,
	stride: 0,
	gait: 0,
	park: 1,
	canopy: 1
};

/**
 * `run` (the chase start) turned into the pose, or null when the run has no
 * repair, no on foot, no ground under the craft or nowhere beside it to stand.
 */
export function repairPose(run: Run, rules: RunRules, holds: 'kit' | 'tape' = 'kit'): Run | null {
	const g = rules.guardian;
	const foot = rules.foot;
	if (!g || !foot || !rules.repair || !run.repair) return null;
	if (holds === 'tape' && !run.cassette) return null;
	const { x, z } = run.craft.position;
	const drop = heightAbove(g.ground, { x, y: run.craft.position.y, z });
	if (!Number.isFinite(drop)) return null;
	const street = run.craft.position.y - drop;
	const craft = {
		position: { x, y: street + g.tuning.parkFootHeight, z },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	const pilot = foot.code.exitPilot(craft, PARKED, g.tuning, foot.tuning, foot.world);
	if (!pilot) return null;
	return {
		...run,
		arrival: run.arrival && { ...run.arrival, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: PARKED,
		foot: pilot,
		footBefore: pilot,
		// No foe on the street: a check holding the key for 5 s is not shot (one hit kills on foot).
		lead: null,
		waves: null,
		repair: { ...run.repair, toolkit: holds === 'kit', heldMs: 0 },
		...(holds === 'tape' && run.cassette
			? { cassette: { ...run.cassette, phase: 'carried' as const } }
			: {}),
		death: { ...run.death, hits: 1, hitAt: run.clock }
	};
}
