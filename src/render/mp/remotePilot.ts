/**
 * Another player's pilot on foot (#1607, #1620, #1645): the player's own
 * generic U.N. Spacy pilot, helmet on, standing, in a remote view (its own
 * model load, its own shadow, never the local pilot's), its helmet stripe in
 * the seat's colour (#1737, core/livery liveryOf), as the radar dot and name
 * tag are (#1592), and a contact shadow under the feet (#1737), its legs
 * walking, running, crouching and jumping as it moves (#2348, ./remoteGait).
 * Render only reads: it draws the pose it is handed.
 */
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { liveryOf } from '../../core/livery/livery';
import type { CarRide } from '../../core/net/mp/messages';
import type { CarSeatPose } from '../city/footStage';
import { cityLookOf } from '../city/haze';
import { createPilotView, type PilotView } from '../city/pilotView';
import type { CraftCopy } from './remoteCraft';
import { createRemoteGait } from './remoteGait';

export interface RemotePilot extends CraftCopy {
	readonly view: PilotView;
}

/** Where in a car's frame its pilot sits (#2489): null for a car this page does not know. */
export type SeatOf = (car: CarRide) => CarSeatPose | null;

/** A remote pilot copy in the seat colour `colour` (`#rrggbb`), sat in the car it is in by `_seatOf`. */
export function createRemotePilot(
	scene: Scene,
	colour: string,
	_seatOf: SeatOf = () => null
): RemotePilot {
	const view = createPilotView(scene, cityLookOf(scene), 'trellis', {
		remote: true,
		livery: liveryOf(colour)
	});
	const root = new TransformNode('mp-pilot', scene);
	const gait = createRemoteGait();
	return {
		root,
		meshes: [],
		view,
		place(pose) {
			// Its legs from its motion and stance (#2348), and the contact shadow the
			// local pilot has (#935, #1737) under the soles, on any ground.
			view.show(gait.step(pose));
		},
		dispose() {
			root.dispose();
			view.dispose();
		}
	};
}
