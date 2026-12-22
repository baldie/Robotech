/**
 * Another player's pilot on foot (#1607, #1620, #1645): the player's own
 * generic U.N. Spacy pilot, helmet on, standing, in a remote view (its own
 * model load, its own shadow, never the local pilot's), its helmet stripe in
 * the seat's colour (#1737, core/livery liveryOf), as the radar dot and name
 * tag are (#1592), and a contact shadow under the feet (#1737). Render only
 * reads: it draws the pose it is handed.
 */
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { liveryOf } from '../../core/livery/livery';
import { CITY_LOOK } from '../city/looks';
import { createPilotView, type PilotView } from '../city/pilotView';
import type { CraftCopy } from './remoteCraft';

export interface RemotePilot extends CraftCopy {
	readonly view: PilotView;
}

/** A remote pilot copy in the seat colour `colour` (`#rrggbb`). */
export function createRemotePilot(scene: Scene, colour: string): RemotePilot {
	const view = createPilotView(scene, CITY_LOOK, 'trellis', {
		remote: true,
		livery: liveryOf(colour)
	});
	const root = new TransformNode('mp-pilot', scene);
	return {
		root,
		meshes: [],
		view,
		place(pose) {
			const facing = 2 * Math.atan2(pose.qy, pose.qw);
			// The soles' height as the floor (#1737): the contact shadow the local pilot
			// has (#935), on any ground, the cascades' cast one aside. A jump's floor does
			// not cross the wire, so a jumping pilot's disc rises with them.
			view.show({ x: pose.x, y: pose.y, z: pose.z, facing, stride: 0, gait: 0, floor: pose.y });
		},
		dispose() {
			root.dispose();
			view.dispose();
		}
	};
}
