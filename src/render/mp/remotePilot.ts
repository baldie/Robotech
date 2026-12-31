/**
 * Another player's pilot on foot (#1607, #1620, #1645): the player's own
 * generic U.N. Spacy pilot, helmet on, standing, in a remote view (its own
 * model load, its own shadow, never the local pilot's), its helmet stripe in
 * the seat's colour (#1737, core/livery liveryOf), as the radar dot and name
 * tag are (#1592), and a contact shadow under the feet (#1737), its legs
 * walking, running, crouching and jumping as it moves (#2348, ./remoteGait).
 * In a car (#2489) it sits in its seat. Render only reads: it draws the pose it is handed.
 */
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { liveryOf } from '../../core/livery/livery';
import type { CarRide } from '../../core/net/mp/messages';
import { seatedPose, type CarSeatPose } from '../city/seatedPose';
import { cityLookOf } from '../city/haze';
import { createPilotView, type PilotView } from '../city/pilotView';
import { climbed } from '../climb';
import type { CraftCopy } from './remoteCraft';
import { createRemoteGait } from './remoteGait';

export interface RemotePilot extends CraftCopy {
	readonly view: PilotView;
}

/** Where in a car's frame its pilot sits (#2489): null for a car this page does not know. */
export type SeatOf = (car: CarRide) => CarSeatPose | null;

/** A remote pilot copy in the seat colour `colour` (`#rrggbb`), sat in the car it is in by `seatOf`. */
export function createRemotePilot(
	scene: Scene,
	colour: string,
	seatOf: SeatOf = () => null,
	/** The small poses on foot (#4080): `?footpose=off` is false. */
	poses = true,
	/** What the body does for a claw, a window, a big drop or a blast (#4082): `?reactions=off` is false. */
	reactions = true,
	/** What the hands are at (#4083): `?handjobs=off` is false. */
	jobs = true
): RemotePilot {
	const view = createPilotView(scene, cityLookOf(scene), 'trellis', {
		remote: true,
		livery: liveryOf(colour)
	});
	const root = new TransformNode('mp-pilot', scene);
	let gait = createRemoteGait(poses, reactions, jobs);
	let sat = false;
	/** The beacon in their hands, as last drawn (#4083). */
	let planting: { readonly ms: number; readonly facing: number } | null = null;
	return {
		root,
		meshes: [],
		view,
		grip: () => view.grip(),
		planting() {
			const grip = planting && view.grip();
			return planting && grip ? { ...planting, grip } : null;
		},
		fade: (k) => view.fade(k),
		ready: () => view.materials.size > 0,
		place(pose, climb) {
			planting = null;
			// In a car (#2489), sat in the seat they took as the local pilot is (#1333), legs still.
			const seat = pose.car && seatOf(pose.car);
			if (seat) {
				sat = true;
				const facing = 2 * Math.atan2(pose.qy, pose.qw);
				view.show(seatedPose(pose.x, pose.y, pose.z, facing, seat));
				return;
			}
			// Out of it: a fresh stride, none of the car's speed in it.
			if (sat) gait = createRemoteGait(poses, reactions, jobs);
			sat = false;
			// Its legs from its motion and stance (#2348), and the contact shadow the
			// local pilot has (#935, #1737) under the soles, on any ground: none in the
			// air (#3003), where the cast shadow alone says how high it is.
			const now = gait.step(pose);
			view.show(climb ? climbed(now, climb) : now);
			// Still said to be held, or being set down.
			const sets = now.work?.find((w) => w.how === 'beacon');
			if (pose.held === 'beacon') planting = { ms: -1, facing: now.facing };
			else if (pose.job === 'beacon' && sets) planting = { ms: sets.ms, facing: now.facing };
		},
		dispose() {
			root.dispose();
			view.dispose();
		}
	};
}
