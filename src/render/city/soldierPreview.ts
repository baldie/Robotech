// The Invid Soldier for "Model preview" and the check sheet (#3255, ./modelPreviews).
import type { PreviewLoad } from './modelPreviews';
import { createSoldierModel, loadSoldier } from './soldierModel';
import { ACTS, createSoldierRig, poseAt, strike, type SoldierAct } from './soldierMoves';

const POSES: readonly (readonly [string, SoldierAct, number, number?])[] = [
	['Stands guard, eye to its left', 'stand', 0.16],
	['Eye to its right', 'stand', 0.38],
	['Notices something', 'notice', 0.6],
	['Arm up: the call', 'point', 0.3],
	['Points: they go', 'point', 0.6],
	['Walks', 'walk', 0.45],
	['Walks, passing', 'walk', 0.5],
	['Runs', 'run', 0.44],
	['Runs, passing', 'run', 0.5],
	['Turns', 'turn', 0.45],
	['Right arm up: the warning', 'fire', 0.21],
	['Fires', 'fire', 0.25],
	['Fires its left', 'fire', 0.665],
	['Hit', 'hit', 0.08],
	['Badly hurt', 'hurt', 0.6],
	['Going down', 'down', 0.65, -0.6],
	['Wrecked', 'wreck', 0.5, -1.1]
];

const load: PreviewLoad = async (scene) => {
	const file = await loadSoldier(scene);
	return {
		acts: ACTS,
		poses: POSES,
		// A few steps off: it is a person's size, and walks up to you.
		ahead: 9,
		make() {
			const model = createSoldierModel(scene, file);
			const rig = createSoldierRig(model);
			return {
				root: model.root,
				meshes: model.meshes,
				pose(act, k) {
					const pose = poseAt(act as SoldierAct, k);
					strike(model, pose, rig);
					return pose;
				},
				dispose: () => model.dispose()
			};
		},
		dispose: () => file.dispose()
	};
};
export default load;
