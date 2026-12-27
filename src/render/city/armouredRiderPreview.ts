// The rider in Cyclone armour for "Model preview" and the check sheet (#3248, ./modelPreviews),
// and what Rook's (./rookPreview) and Rand's (./randPreview) share with it.
import type { PreviewFile, PreviewLoad } from './modelPreviews';
import {
	createArmouredRiderModel,
	loadArmouredRider,
	type ArmouredRiderModel
} from './armouredRiderModel';
import {
	actsOf,
	createRiderRig,
	poseAt,
	RIDER,
	strike,
	type RiderAct,
	type RiderBuild
} from './armouredRiderMoves';

const poses = ({ fires }: RiderBuild): PreviewFile['poses'] => [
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
	[fires === 'launchers' ? 'Launchers up' : 'Takes aim', 'fire', 0.3],
	['Fires', 'fire', 0.36],
	['Hit', 'hit', 0.08]
];

/** A rider's preview: `create` makes one of it, and `dispose` lets its file go. */
export const riderPreview = (
	build: RiderBuild,
	create: () => ArmouredRiderModel,
	dispose: () => void
): PreviewFile => ({
	acts: actsOf(build),
	poses: poses(build),
	// A few steps off: it is a person's size, and walks up to you.
	ahead: 9,
	make() {
		const model = create();
		const rig = createRiderRig(model, build);
		return {
			root: model.root,
			meshes: model.meshes,
			pose(act, k) {
				const pose = poseAt(act as RiderAct, k, build);
				strike(model, pose, rig);
				return pose;
			},
			dispose: () => model.dispose()
		};
	},
	dispose
});

const load: PreviewLoad = async (scene) => {
	const file = await loadArmouredRider(scene);
	return riderPreview(
		RIDER,
		() => createArmouredRiderModel(scene, file),
		() => file.dispose()
	);
};
export default load;
