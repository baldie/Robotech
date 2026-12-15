/**
 * `?repairpose=1` (#754, capture, test and debug only): the chase start, but
 * the Veritech parked in Guardian on the street under it, the pilot out
 * beside it with a toolkit in hand and one hull hit to mend: the moment the
 * hold can repair. Lets a headless check press the real keys on the real
 * built game, and a capture show the radial, without the walk to a depot.
 * The foes are left out, so nothing shoots the pilot during the hold.
 * Never the way a player reaches repair: repair is standard (#605 A).
 *
 * `?repairpose=tape` (#918): the same, with Minmei's tape in the pilot's hand
 * instead of the kit, to see the tape held and to drop it.
 *
 * `?repairpose=stereo` (#993, test only): the tape in hand, the pilot on foot
 * inside the stereo's shop a step from the boombox, facing it: one Use press
 * puts the disc in, so the audio check hears the insert click where a player
 * does, indoors.
 */
import { heightAbove } from '../gear/gear';
import { lookRotation } from '../mission/sequencer';
import type { ModeState } from '../guardian/mode';
import type { Run, RunRules } from '../run';
import { takeDisc } from '../cassette/cassette';

export function wantsRepairPose(search: string): boolean {
	return repairPoseKind(search) !== null;
}

/**
 * Which pose: `1` beside the Veritech with the kit, `tape` (#918) beside it
 * with Minmei's tape in hand instead, `rack` (#920, capture only) the pilot
 * on the sidewalk at the first depot's rack, no kit yet, for the Use prompt's
 * Take repair kit, `stereo` (#993, test only) the tape in hand at the boombox.
 * Null without the switch.
 */
export function repairPoseKind(search: string): RepairPoseKind | null {
	const asked = new URLSearchParams(search).get('repairpose')?.trim().toLowerCase();
	return asked === '1'
		? 'craft'
		: asked === 'tape' || asked === 'rack' || asked === 'stereo'
			? asked
			: null;
}

export type RepairPoseKind = 'craft' | 'tape' | 'rack' | 'stereo';

/** How far (m) out of the stereo's desk toward its door the pilot stands in `stereo`: inside CASSETTE.reach. */
export const STEREO_STEP = 1.2;

/** Guardian standing parked on its feet, canopy open: as it is with the pilot out. */
export const PARKED: ModeState = {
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
export function repairPose(
	run: Run,
	rules: RunRules,
	kind: RepairPoseKind = 'craft',
	/** For `rack`: the first depot's unit out of its front (core/depot/depots `out`). */
	out: { x: number; z: number } = { x: 1, z: 0 }
): Run | null {
	const g = rules.guardian;
	const foot = rules.foot;
	if (!g || !foot || !rules.repair || !run.repair) return null;
	const tape = kind === 'tape' || kind === 'stereo';
	if (tape && !run.cassette) return null;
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
	const posed: Run = {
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
		repair: { ...run.repair, toolkit: kind === 'craft', heldMs: 0 },
		...(tape && run.cassette ? { cassette: takeDisc(run.cassette, 0) } : {}),
		death: { ...run.death, hits: 1, hitAt: run.clock }
	};
	if (kind === 'stereo') {
		// At the boombox (#993): inside its shop, a step out from its desk, facing it.
		const stereo = rules.cassette?.sites.stereos[0];
		if (!stereo) return null;
		const position = {
			x: stereo.at.x + stereo.out.x * STEREO_STEP,
			y: stereo.at.y,
			z: stereo.at.z + stereo.out.z * STEREO_STEP
		};
		const facing = Math.atan2(-stereo.out.x, -stereo.out.z);
		const there = { ...pilot, position, facing, yaw: facing, pitch: -0.15 };
		return { ...posed, foot: there, footBefore: there };
	}
	if (kind !== 'rack') return posed;
	// At the rack (#920): a step out from it toward the street, facing it.
	const rack = rules.repair.racks[0];
	if (!rack) return null;
	const position = { x: rack.at.x + out.x * 1.5, y: rack.at.y, z: rack.at.z + out.z * 1.5 };
	const facing = Math.atan2(-out.x, -out.z);
	const there = { ...pilot, position, facing, yaw: facing, pitch: -0.15 };
	return { ...posed, foot: there, footBefore: there };
}
