// The Cyclone in armour (#2915), for "Model preview" and the check sheet
// (./modelPreviews): the change, and what is made here for it to do once it stands.
import type { PreviewLoad } from './modelPreviews';
import { ARMOUR } from '../../core/drive/armour';
import { fallingPose } from './armourFall';
import { ARMOUR_MOVES, bootAt, catches, NO_MOVES, shoveAt } from './armourMoves';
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
/** Banked in a glide that way (#4087), and thrown by a blow. */
const banks = (way: number) => ({
	seconds: 0.4,
	at: (k: number): Partial<StancePose> => ({
		...{ ahead: sprint, jog, sprint, hover: 1, steps: 0, lean: leanOf(sprint, 0, jog, sprint) },
		moves: { ...NO_MOVES, tip: { ahead: 0, right: way * k * ARMOUR_MOVES.bank.most } }
	})
});
const shoved = (ahead: number, right: number) => ({
	seconds: ARMOUR.grace / 1000,
	at: (k: number): Partial<StancePose> => {
		const [t, way] = [k * ARMOUR.grace, { ahead, right }];
		const by = shoveAt(t);
		return {
			hurt: 1 - k,
			moves: {
				...NO_MOVES,
				shove: { ahead: ahead * by, right: right * by },
				boot: { side: catches(way), way, ...bootAt(t) },
				caught: 1
			}
		};
	}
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
	// #4087's four, at their fullest and on the way there.
	drop: { seconds: 0.5, at: (k) => ({ air: 1, moves: { ...NO_MOVES, drop: k } }) },
	kneel: { seconds: 0.5, at: (k) => ({ moves: { ...NO_MOVES, kneel: k } }) },
	bankright: banks(1),
	bankleft: banks(-1),
	stops: {
		seconds: 0.3,
		at: (k) => ({
			...{ ahead: 8, jog, sprint, hover: 1, steps: 0 },
			moves: { ...NO_MOVES, brake: k, tip: { ahead: -k * ARMOUR_MOVES.bank.back, right: 0 } }
		})
	},
	shovedback: shoved(-1, 0),
	shovedahead: shoved(1, 0),
	shovedright: shoved(0, 1),
	shovedleft: shoved(0, -1),
	ready: { seconds: 0.5, at: (k) => ({ moves: { ...NO_MOVES, ready: k } }) },
	readyair: { seconds: 0.5, at: (k) => ({ air: 1, moves: { ...NO_MOVES, ready: k } }) },
	// #4088: braced with its panels open, then rocked back as they leave.
	braces: { seconds: 0.3, at: (k) => ({ salvo: { square: k, rock: 0, open: k, left: 4 } }) },
	rocks: { seconds: 0.3, at: (k) => ({ salvo: { square: 1, rock: k, open: 1, left: 0 } }) },
	// #4089: destroyed, going down on its knees.
	falls: { seconds: 1, at: (k) => fallingPose(STANDING, { ahead: -1, right: 0 }, k * 1000, 0) },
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
	['Boot drop', 'drop', 1],
	['On one knee', 'kneel', 1],
	['Half way down', 'kneel', 0.5],
	['Banks right', 'bankright', 1],
	['Banks left', 'bankleft', 1],
	['Stops', 'stops', 1],
	['Hit in front', 'shovedback', 0.22],
	['Hit behind', 'shovedahead', 0.22],
	['Hit from its left', 'shovedright', 0.22],
	['Hit from its right', 'shovedleft', 0.22],
	['Ready', 'ready', 1],
	['Ready in the air', 'readyair', 1],
	['Braced for its missiles', 'braces', 1],
	['Panels half open', 'braces', 0.5],
	['Rocked back by them', 'rocks', 1],
	['Burnt out', 'burnt', 0],
	['Thrown by the last blow', 'falls', 0.3],
	['Going down', 'falls', 0.52],
	['On its knees', 'falls', 0.66],
	['Down for good', 'falls', 1]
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
					model.burn(act === 'burnt' ? 1 : act === 'falls' ? Math.min(1, k * 3) : 0);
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
