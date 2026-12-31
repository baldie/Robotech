// The Cyclone's rider working it (#4085), for "Model preview" and the check sheet
// (./modelPreviews): each of the moves ./ridePose makes, held on flat ground.
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CYCLONE_HANDLING } from '../../core/drive';
import { createCycloneModel, loadCyclone } from './cycloneModel';
import type { PreviewLoad } from './modelPreviews';
import { leantBy, RIDE_LOOK, roadUnder, springAt, TYRE } from './rideLook';
import { SEATED, type RidePose } from './ridePose';

const FLAT = { pitch: 0, roll: 0, lift: 0 };
/** Core's most lean, to the right. */
const LEANT = CYCLONE_HANDLING.lean.roll;
type Moment = { readonly pose: Partial<RidePose>; readonly roll?: number };
const corner = (hang: number, tuck = 0): Moment => ({
	pose: { hang, tuck },
	roll: hang * (LEANT - RIDE_LOOK.over)
});
/** There and back over an act. */
const wave = (k: number) => Math.sin(k * Math.PI);
const MOVES: Readonly<Record<string, (k: number) => Moment>> = {
	corner: (k) => corner(Math.sin(k * Math.PI * 2)),
	tuck: (k) => ({ pose: { tuck: wave(k) } }),
	brake: (k) => ({ pose: { sit: wave(k) } }),
	slide: (k) => ({ pose: { foot: wave(k), slide: 1 }, roll: LEANT * wave(k) }),
	stop: (k) => ({ pose: { foot: -wave(k) }, roll: RIDE_LOOK.tilt * wave(k) }),
	air: (k) => ({ pose: { rise: wave(k) } }),
	land: (k) => ({
		pose: {
			fold: Math.max(0, springAt(k)),
			squash: RIDE_LOOK.land.squash[1] * springAt(k)
		}
	})
};
const POSES: readonly (readonly [string, string, number])[] = [
	['Knee down, right', 'corner', 0.25],
	['Knee down, left', 'corner', 0.75],
	['Half way over', 'corner', 1 / 12],
	['Sat as made', 'tuck', 0],
	['Tucked', 'tuck', 0.5],
	['Braking', 'brake', 0.5],
	['Sliding right', 'slide', 0.5],
	['Stopped', 'stop', 0.5],
	['In the air', 'air', 0.5],
	['Lands hard', 'land', 0.22]
];

const load: PreviewLoad = async (scene) => {
	const files = await loadCyclone(scene);
	return {
		acts: Object.fromEntries(Object.keys(MOVES).map((act) => [act, act === 'corner' ? 4 : 2])),
		poses: POSES,
		make() {
			const model = createCycloneModel(scene, files);
			const root = new TransformNode('Cyclone ridden', scene);
			const lean = new TransformNode('Cyclone leant', scene);
			lean.parent = root;
			lean.rotationQuaternion = new Quaternion();
			model.root.parent = lean;
			return {
				root,
				meshes: model.meshes,
				pose(act, k) {
					const { pose: some, roll = 0 } = MOVES[act]!(k);
					const pose = { ...SEATED, ...some };
					const turn = leantBy({ pitch: 0, roll });
					const lift = TYRE * Math.abs(roll);
					lean.position.y = lift;
					lean.rotationQuaternion!.set(turn.x, turn.y, turn.z, turn.w);
					const { up, over } = roadUnder(FLAT, turn, lift);
					model.steer(pose.hang * 0.5);
					model.ride(pose, { up, over: over - pose.squash * up.y });
					return { ahead: 0, turned: 0 };
				},
				dispose() {
					model.dispose();
					root.dispose();
				}
			};
		},
		dispose() {
			files.cyclone.dispose();
			files.rider.dispose();
		}
	};
};
export default load;
