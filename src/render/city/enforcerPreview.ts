// The Invid Enforcer for "Model preview" and the check sheet (#3247, ./modelPreviews).
import type { PreviewLoad } from './modelPreviews';
import { createEnforcerModel, loadEnforcer } from './enforcerModel';
import { ACTS, createEnforcerRig, poseAt, strike, type EnforcerAct } from './enforcerMoves';

const POSES: readonly (readonly [string, EnforcerAct, number, number?])[] = [
	['Stands, its guns hunting', 'stand', 0.3],
	['Walks: weight on its left', 'walk', 0.4],
	['Walks: weight on its right', 'walk', 0.5],
	['Turns, in heavy steps', 'turn', 0.45],
	['Chin guns', 'chin', 0.5],
	['Big guns on one place', 'fire', 0.21],
	['Charging: two of three lit', 'fire', 0.4],
	['Fires', 'fire', 0.62],
	['Claw out: the warning', 'swat', 0.42],
	['Claw across', 'swat', 0.62],
	['Hit', 'hit', 0.08],
	['Badly hurt', 'hurt', 0.6],
	['Going down', 'down', 0.65, 4],
	['Wrecked', 'wreck', 0.5, 7.5]
];

const load: PreviewLoad = async (scene) => {
	const file = await loadEnforcer(scene);
	return {
		acts: ACTS,
		poses: POSES,
		// Twice the others' size, and it falls its own length toward you.
		ahead: 30,
		make() {
			const model = createEnforcerModel(scene, file);
			const rig = createEnforcerRig(model);
			return {
				root: model.root,
				meshes: model.meshes,
				pose(act, k) {
					const pose = poseAt(act as EnforcerAct, k);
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
