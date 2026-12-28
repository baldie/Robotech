// The Cyclone in armour (#2915), for "Model preview" and the check sheet
// (./modelPreviews): the change, and what is made here for it to do once it stands.
import type { PreviewLoad } from './modelPreviews';
import { ARMOUR } from '../../core/drive/armour';
import { createCycloneModel, loadCyclone } from './cycloneModel';
import { LOCKS } from './cycloneSwap';
import { createCycloneSwapModel } from './cycloneSwapModel';
import { loadRand } from './randModel';
import { leanOf, STANDING, type StancePose } from './cycloneStance';

const {
	jog,
	sprint,
	strideLength,
	sprintStrideLength = strideLength,
	walkStrideLength
} = ARMOUR.legs;
/** Two strides of it at `speed`, `pace` m apart. */
const going = (speed: number, pace: number, right = 0) => ({
	seconds: (2 * pace) / Math.hypot(speed, right),
	at: (k: number): Partial<StancePose> => ({
		...{ stride: 2 * k, pace, ahead: speed, right, jog, sprint },
		lean: leanOf(speed, right, jog, sprint)
	})
});
const MOVES: Readonly<
	Record<string, { readonly seconds: number; at(k: number): Partial<StancePose> }>
> = {
	stand: { seconds: 3.7, at: (k) => ({ time: k * 3.7 }) },
	walk: going(2, walkStrideLength),
	run: going(jog, strideLength),
	sprint: going(sprint, sprintStrideLength),
	backs: going(-jog, strideLength),
	sideruns: going(0, sprintStrideLength, sprint),
	sidestep: going(0, walkStrideLength, 2),
	aim: { seconds: 2, at: (k) => ({ aim: 1, pitch: 0.5 * Math.sin(2 * Math.PI * k) }) },
	fire: { seconds: 0.4, at: (k) => ({ aim: 1, kick: 1 - ((k * 4) % 1) }) },
	launch: { seconds: 1, at: (k) => ({ aim: 1, launch: Math.min(1, 4 * Math.min(k, 1 - k)) }) },
	hit: { seconds: 0.5, at: (k) => ({ hurt: 1 - k }) },
	burnt: { seconds: 1, at: () => ({}) }
};
const POSES: readonly (readonly [string, string, number])[] = [
	['The motorcycle', 'change', 0],
	['Right boot', 'change', LOCKS.shin_R],
	['Left boot', 'change', LOCKS.shin_L],
	['Thighs', 'change', LOCKS.thigh],
	['Hips', 'change', LOCKS.hips],
	['Chest', 'change', LOCKS.chest],
	['Right arm', 'change', LOCKS.arm_R],
	['Left arm', 'change', LOCKS.arm_L],
	['Wheels and engines', 'change', LOCKS.pack],
	['Helmet', 'change', LOCKS.head],
	['Changed', 'change', 1],
	['Stands', 'stand', 0],
	['Walks', 'walk', 0],
	['Walks, passing', 'walk', 0.3],
	['Runs', 'run', 0],
	['Runs, passing', 'run', 0.3],
	['Sprints', 'sprint', 0],
	['Sprints, passing', 'sprint', 0.3],
	['Runs back', 'backs', 0.05],
	['Sprints sideways', 'sideruns', 0.05],
	['Sidesteps', 'sidestep', 0.05],
	['Aims', 'aim', 0],
	['Aims up', 'aim', 0.25],
	['Aims down', 'aim', 0.75],
	['Launches', 'launch', 0.5],
	['Hit', 'hit', 0],
	['Burnt out', 'burnt', 0]
];

const load: PreviewLoad = async (scene) => {
	const [files, armour] = await Promise.all([loadCyclone(scene), loadRand(scene)]);
	return {
		acts: {
			change: ARMOUR.changeMs / 1000,
			...Object.fromEntries(Object.entries(MOVES).map(([act, { seconds }]) => [act, seconds]))
		},
		poses: POSES,
		make() {
			const model = createCycloneSwapModel(scene, createCycloneModel(scene, files), armour);
			return {
				root: model.root,
				meshes: model.meshes,
				pose(act, k) {
					const move = MOVES[act];
					model.burn(act === 'burnt' ? 1 : 0);
					if (!move) model.change(k);
					else model.stand({ ...STANDING, ...move.at(k) });
					return { ahead: 0, turned: 0 };
				},
				dispose: () => model.dispose()
			};
		},
		dispose() {
			files.cyclone.dispose();
			files.rider.dispose();
			armour.dispose();
		}
	};
};
export default load;
