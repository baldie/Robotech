// The Invid Shock Trooper, or with no guns the plain Trooper, for "Model preview" and
// the check sheet (#3246, ./modelPreviews).
import type { PreviewLoad } from './modelPreviews';
import { createTrooperLegs } from './shockTrooperLegs';
import { createTrooperModel, loadShockTrooper } from './shockTrooperModel';
import { ACTS, actsOf, poseAt, strike, type TrooperAct } from './shockTrooperMoves';

const POSES: readonly (readonly [string, TrooperAct, number])[] = [
	['Stands, looking about', 'stand', 0.25],
	['Notices', 'notice', 0.5],
	['Walks', 'walk', 0.45],
	['Turns', 'turn', 0.5],
	['Runs', 'run', 0.45],
	['Claw up: the warning', 'claw', 0.42],
	['Claw down', 'claw', 0.64],
	['Guns level', 'fire', 0.45],
	['Fires', 'fire', 0.53],
	['Hit', 'hit', 0.1],
	['Badly hurt', 'hurt', 0.6],
	['Going down', 'down', 0.75],
	['Wrecked', 'wreck', 0.5]
];

export default (guns: boolean): PreviewLoad =>
	async (scene) => {
		const file = await loadShockTrooper(scene);
		const acts = actsOf(guns);
		return {
			acts: Object.fromEntries(acts.map((act) => [act, ACTS[act]])),
			poses: POSES.filter(([, act]) => acts.includes(act)),
			make() {
				const model = createTrooperModel(scene, file, guns);
				const legs = createTrooperLegs(model);
				return {
					root: model.root,
					meshes: model.meshes,
					pose(act, k) {
						const pose = poseAt(act as TrooperAct, k);
						strike(model, pose, legs);
						return pose;
					},
					dispose: () => model.dispose()
				};
			},
			dispose: () => file.dispose()
		};
	};
