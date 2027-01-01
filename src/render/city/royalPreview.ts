// The Royal Command Battloid for "Model preview" and the check sheet, in each of its
// paints (#3427, #3429, #4359, ./modelPreviews).
import type { PreviewLoad } from './modelPreviews';
import { createRoyalModel, loadRoyal, type RoyalPaint } from './royalModel';
import { ACTS, createRoyalRig, poseAt, strike, type RoyalAct } from './royalMoves';

const POSES: readonly (readonly [string, RoyalAct, number, number?])[] = [
	['Stands, looking about', 'stand', 0.25],
	['Walks: weight on its left', 'walk', 0.375],
	['Walks: weight on its right', 'walk', 0.5],
	['Turns', 'turn', 0.45],
	['Runs', 'run', 0.44],
	['Runs, the other foot', 'run', 0.56],
	['Aims, its cannon lighting', 'fire', 0.4],
	['Fires', 'fire', 0.486],
	['Gun arm half up, unsure', 'waver', 0.4],
	['And sinking again', 'waver', 0.8],
	['Points the others at you', 'point', 0.55],
	['Guards with both shields', 'guard', 0.45],
	['Pods open', 'pods', 0.4],
	['Missiles going', 'pods', 0.53],
	['Crouches to take off', 'takeoff', 0.3],
	['Leaves the ground', 'takeoff', 0.55],
	['Hovers', 'hover', 0.5],
	['Flies', 'fly', 0.5],
	['Comes round in the air', 'wheel', 0.5],
	['Lands', 'land', 0.5],
	['Its knees take it', 'land', 0.7],
	['Hit', 'hit', 0.1],
	['Badly hurt', 'hurt', 0.6],
	['Going down', 'down', 0.65, 3],
	['Wrecked', 'wreck', 0.5, 4.5]
];

export default (paint: RoyalPaint): PreviewLoad =>
	async (scene) => {
		const file = await loadRoyal(scene, paint);
		return {
			acts: ACTS,
			poses: POSES,
			// It walks 7 m toward you, flies 10, and falls its own length.
			ahead: 28,
			make() {
				const model = createRoyalModel(scene, file, paint);
				const rig = createRoyalRig(model);
				return {
					root: model.root,
					meshes: model.meshes,
					pose(act, k) {
						const pose = poseAt(act as RoyalAct, k);
						strike(model, pose, rig);
						return pose;
					},
					dispose: () => model.dispose()
				};
			},
			dispose: () => file.dispose()
		};
	};
