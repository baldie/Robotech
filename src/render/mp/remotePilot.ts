/**
 * Another player's pilot on foot (#1607, #1620, #1645, #1737). A typed stub:
 * the TDD gate's test commit, drawn as tabs.ts draws it today.
 */
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { CITY_LOOK } from '../city/looks';
import { createPilotView, type PilotView } from '../city/pilotView';
import type { CraftCopy } from './remoteCraft';

export interface RemotePilot extends CraftCopy {
	readonly view: PilotView;
}

export function createRemotePilot(scene: Scene, _colour: string): RemotePilot {
	const view = createPilotView(scene, CITY_LOOK, 'trellis', { remote: true });
	const root = new TransformNode('mp-pilot', scene);
	return {
		root,
		meshes: [],
		view,
		place(pose) {
			const facing = 2 * Math.atan2(pose.qy, pose.qw);
			view.show({ x: pose.x, y: pose.y, z: pose.z, facing, stride: 0, gait: 0 });
		},
		dispose() {
			root.dispose();
			view.dispose();
		}
	};
}
