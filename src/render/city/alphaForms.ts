// Where each joint of the Alpha Fighter is in each of its three forms (#4361). Its file
// stands as the Battloid; `FOLDED` is where tools/assets/blender/alpha_veritech.py found the
// same joints in the fighter, so there its parts are the fighter's to the millimetre
// (alphaForms.test.ts), and `GUARDIAN` is between the two: the fighter's nose, body and wings
// on the Battloid's arms and legs. Metres, and y = 0 the ground each form stands on.
import { ALPHA_GEAR } from './fighterGear';

/** 0 the fighter, 1 the Guardian, 2 the Battloid, and anything between is on its way. */
export const FORMS = { fighter: 0, guardian: 1, battloid: 2 } as const;

const MIDDLE = ['Body', 'Waist', 'Head', 'Nose', 'Sensor'] as const;
const SIDED = ['Wing', 'Arm', 'Fore', 'Hand', 'Thigh', 'Shin', 'Toe', 'Heel'] as const;
type Sided = (typeof SIDED)[number];
export type AlphaJoint = (typeof MIDDLE)[number] | `${Sided}.${'L' | 'R'}`;
export const ALPHA_JOINTS: readonly AlphaJoint[] = [
	...MIDDLE,
	...SIDED.flatMap((j) => [`${j}.L`, `${j}.R`] as const)
];
/** What only the Battloid has: in the fighter it is packed away inside. */
export const PACKED = ['Sensor', 'Hand.L', 'Hand.R', 'Heel.L', 'Heel.R'] as const;
export type FighterPart = Exclude<AlphaJoint, (typeof PACKED)[number]>;
export const FIGHTER_PARTS = ALPHA_JOINTS.filter(
	(j): j is FighterPart => !(PACKED as readonly string[]).includes(j)
);
export type AnyAlphaJoint =
	AlphaJoint | `F.${FighterPart}` | `B.${AlphaJoint}` | 'Gun' | (typeof ALPHA_GEAR)[number];
export const ALL_JOINTS: readonly AnyAlphaJoint[] = [
	...ALPHA_JOINTS,
	...FIGHTER_PARTS.map((j) => `F.${j}` as const),
	...ALPHA_JOINTS.map((j) => `B.${j}` as const),
	'Gun',
	...ALPHA_GEAR
];

export type Spot = readonly [x: number, y: number, z: number];

/** The fighter's joints, parked on its wheels; turned as `turned` says, degrees. A right one is its left's mirror. */
export const FOLDED = {
	Body: [0, 0.35, -0.5],
	Waist: [0, 1.15, -0.75],
	Head: [0, 1.78, 1.28],
	Nose: [0, 2, 0.5],
	Sensor: [-0.6, 1.3, 0.2],
	Wing: [1.35, 1.9, -3.5],
	Arm: [0.8, 2.47, -1.9],
	Fore: [0.8, 2.47, -2.35],
	Hand: [0.8, 2.4, -3.1],
	Thigh: [0.82, 1.25, -0.95],
	Shin: [0.95, 1.25, -1.72],
	Toe: [1.2, 1.25, -3.75],
	Heel: [0.95, 1.2, -3.75]
} as const satisfies Record<string, Spot>;
/** Degrees about x in the fighter; the limbs lie back (and, first, a quarter-turn about their own length). */
export const FOLDED_PITCH = {
	Waist: 90,
	Head: 180,
	Nose: -90,
	Wing: -90,
	limb: 90,
	twist: 90,
	Toe: 90
} as const;

/** The Guardian: its body's height, and where the rest is from it. A taste guess (silhouettes), not yet seen by David. */
export const GUARDIAN = {
	/** The top of its shoulders is canon's 5.72 m. */
	body: [0, 2.97, 0.1] as Spot,
	hip: [0.82, 0.55, -0.35] as Spot,
	nose: { at: [0, 1.62, 1] as Spot, pitch: -80 },
	head: [0, 1.62, -0.12] as Spot,
	wing: { at: [1.35, 1.5, -2.5] as Spot, pitch: -90, droop: 32 }
} as const;
