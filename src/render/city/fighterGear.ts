// The Alpha and Beta Fighters' landing gear (#4336): how each leg, brace and door folds
// into its hull, and when. The files stand with it down (tools/assets/blender/fighter_gear.py
// cuts it free and gives each piece a joint); folded, all of it is inside the hull, which
// fighterGear.test.ts holds it to. Nobody works it: it follows the height, up after takeoff
// and down again to land. Whoever flies one (#4363) can turn it by a clock of its own.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { clamp, smoothstep } from '../../core/math';
import type { JointedModel } from './jointedModel';

export const ALPHA_GEAR = [
	'NoseLeg',
	'NoseBrace',
	'MainLeg.L',
	'MainLeg.R',
	'MainBrace.L',
	'MainBrace.R'
] as const;
export const BETA_GEAR = ['NoseLeg', 'MainLeg.L', 'MainLeg.R', 'Door.L', 'Door.R'] as const;
export type AlphaGear = (typeof ALPHA_GEAR)[number];
export type BetaGear = (typeof BETA_GEAR)[number];

/** How a piece goes away: turned (radians about x and z), slid (m), and over what part of the whole. A right one is its left's mirror. */
interface Fold {
	readonly x?: number;
	readonly z?: number;
	readonly by?: readonly [number, number, number];
	readonly from: number;
	readonly to: number;
}
const deg = Math.PI / 180;

/** The nose leg swings ahead into the nose, the main ones back into the legs' housings. */
const ALPHA_FOLDS: Readonly<Record<AlphaGear, Fold>> = {
	NoseLeg: { x: -90 * deg, by: [0, 0.2, -0.3], from: 0, to: 1 },
	NoseBrace: { x: -50 * deg, by: [0, 0.12, 0.1], from: 0, to: 0.9 },
	...both('MainLeg', { x: 90 * deg, by: [-0.2, 0.5, 0], from: 0, to: 1 }),
	...both('MainBrace', { x: 45 * deg, by: [-0.2, 0.35, 0], from: 0, to: 0.9 })
};
/** The nose wheels swing ahead into the end of the beam, the main ones up into the legs; then the doors shut flat on the hull. */
const BETA_FOLDS: Readonly<Record<BetaGear, Fold>> = {
	NoseLeg: { x: -135 * deg, by: [0, 0.21, 0], from: 0, to: 0.8 },
	...both('MainLeg', { z: 45 * deg, by: [0.2, 1.25, 0.1], from: 0, to: 0.8 }),
	...both('Door', { z: 120 * deg, from: 0.6, to: 1 })
};

function both<N extends string>(name: N, fold: Fold) {
	return { [`${name}.L`]: fold, [`${name}.R`]: fold } as Record<`${N}.L` | `${N}.R`, Fold>;
}

const slid = new Vector3();
function folded<J extends string>(
	model: JointedModel<J>,
	folds: Readonly<Partial<Record<J, Fold>>>,
	down: number
): void {
	const away = 1 - clamp(down, 0, 1);
	for (const joint of Object.keys(folds) as J[]) {
		const { x = 0, z = 0, by = [0, 0, 0], from, to } = folds[joint]!;
		const k = smoothstep(from, to, away);
		model.turn(joint, x * k, 0, z * k);
		slid.set(by[0] * k * (joint.endsWith('.R') ? -1 : 1), by[1] * k, by[2] * k);
		model.slide(joint, slid);
	}
}

/** Puts the gear `down` of the way out: 1 on its wheels, 0 folded away. */
export const alphaGear = (model: JointedModel<'Body' | AlphaGear>, down: number) =>
	folded(model, ALPHA_FOLDS, down);
export const betaGear = (model: JointedModel<'Body' | BetaGear>, down: number) =>
	folded(model, BETA_FOLDS, down);

/** It starts up (and is fully down) at the first of these heights (m), and is away by the second. */
export const GEAR_HEIGHTS = { down: 1, away: 6 } as const;

/** How far out it is, 1 to 0, with the wheels' ground `height` m below where they stand. */
export const gearAt = (height: number): number =>
	1 - clamp((height - GEAR_HEIGHTS.down) / (GEAR_HEIGHTS.away - GEAR_HEIGHTS.down), 0, 1);
