// The rider in Cyclone armour for "Model preview" and the check sheet (#3248, ./modelPreviews).
import type { PreviewLoad } from './modelPreviews';
import { createArmouredRiderModel, loadArmouredRider } from './armouredRiderModel';
import { ACTS, createRiderRig, poseAt, strike, type RiderAct } from './armouredRiderMoves';

const POSES: readonly (readonly [string, RiderAct, number])[] = [
	['Stands', 'stand', 0],
	['Its weight on its left', 'stand', 0.25],
	['Looks round', 'look', 0.25],
	['Walks', 'walk', 0.45],
	['Walks, passing', 'walk', 0.5],
	['Runs', 'run', 0.42],
	['Runs, passing', 'run', 0.5],
	['Turns', 'turn', 0.4],
	['Nods', 'nod', 0.3],
	['Lifts a hand', 'wave', 0.4],
	['Launchers up', 'fire', 0.3],
	['Fires', 'fire', 0.36],
	['Hit', 'hit', 0.08]
];

const load: PreviewLoad = async (scene) => {
	const file = await loadArmouredRider(scene);
	return {
		acts: ACTS,
		poses: POSES,
		// A few steps off: it is a person's size, and walks up to you.
		ahead: 9,
		make() {
			const model = createArmouredRiderModel(scene, file);
			const rig = createRiderRig(model);
			return {
				root: model.root,
				meshes: model.meshes,
				pose(act, k) {
					const pose = poseAt(act as RiderAct, k);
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
