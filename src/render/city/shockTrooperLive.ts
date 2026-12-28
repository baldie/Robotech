// How a Shock Trooper holds itself in a fight (#3425): breaking out of the ground, sat
// half out of it, its guns brought down level, its kick, and slumped over where it was
// killed. The model preview's acts (./shockTrooperMoves) stay as they are; this is the
// game's own, worked out from what core says it is doing. Its legs are under the ground
// for all of it. Every number is a guess (taste: pacing, silhouettes), not yet seen by David.
import type { ArmPose, TrooperPose } from './shockTrooperMoves';
import { clamp, mix, step } from './jointedMoves';

export interface TrooperLiving {
	/** How far out it is, 0 under the ground to 1 sat as high as it sits, and whether it is on its way out rather than in. */
	readonly out: number;
	readonly climbs: boolean;
	/** Its guns: 0 as they ride, 1 level; the kick of a pair, 1 to 0; and the light in their mouths. */
	readonly aim: number;
	readonly kick: number;
	readonly lit: number;
	/** Just hurt, 1 to 0; and how far it has slumped, 0 to 1. */
	readonly struck: number;
	readonly fallen: number;
	/** Its eye turned to its left, radians. */
	readonly look: number;
}

type Turn = readonly [number, number, number];
const turn = (a: Turn, b: Turn, k: number): Turn => [
	mix(a[0], b[0], k),
	mix(a[1], b[1], k),
	mix(a[2], b[2], k)
];
const arm = (a: ArmPose, b: ArmPose, k: number): ArmPose => ({
	arm: turn(a.arm, b.arm, k),
	fore: turn(a.fore, b.fore, k),
	claws: mix(a.claws, b.claws, k)
});

/** Up ahead of it, claws wide: what comes out of the ground first. */
const REACHES: ArmPose = { arm: [-1.1, 0, -0.1], fore: [-0.6, 0.3, 0], claws: -0.3 };
/** Down either side of it, its weight on them as it heaves itself up. */
const HEAVES: ArmPose = { arm: [-0.3, 0, 0.16], fore: [0.25, 0, 0.12], claws: 0.2 };
/** Sat there: its claws on the ground before it. */
const RESTS: ArmPose = { arm: [-0.12, 0, 0.1], fore: [-0.1, 0, 0.15], claws: 0.08 };
/** Drawn in under its guns as they come down past its shoulders. */
const BRACED: ArmPose = { arm: [0.05, 0, -0.08], fore: [-0.15, 0, 0.2], claws: 0.12 };
const LIMP: ArmPose = { arm: [-0.18, 0, -0.04], fore: [-0.15, 0, 0.38], claws: 0 };
/** The guns brought down level, radians (./shockTrooperMoves `fire`). */
const LEVEL = 0.31;

export function liveAt(now: TrooperLiving): TrooperPose {
	const { out, climbs, aim, kick, lit, struck, fallen, look } = now;
	// Arms first, then the heave; going in, it only folds itself down after them.
	const heave = climbs ? step(out, 0.3, 0.65) * (1 - step(out, 0.75, 1)) : 0;
	const reach = climbs ? 1 - step(out, 0.3, 0.6) : 0.7 * (1 - step(out, 0.1, 0.9));
	const held = arm(arm(RESTS, HEAVES, heave), REACHES, reach);
	const arms = arm(arm(held, BRACED, aim), LIMP, fallen);
	const live = 1 - fallen;
	return {
		ahead: 0,
		turned: 0,
		body: {
			up: (-0.14 * aim - 0.05 * kick - 0.06 * struck) * live - 0.25 * fallen,
			ahead: (0.05 * aim - 0.16 * kick - 0.12 * struck) * live + 0.1 * fallen,
			pitch: (0.16 * heave - 0.1 * reach - 0.13 * kick - 0.12 * struck) * live + 0.36 * fallen,
			yaw: 0.08 * struck * live,
			roll: 0.06 * struck * live + 0.05 * fallen
		},
		feet: { L: {}, R: {} },
		arms: { L: arms, R: arms },
		guns: (LEVEL * aim - 0.13 * kick) * live + 0.28 * fallen,
		look: look * live,
		eye: clamp((0.75 + 0.25 * aim - 0.4 * struck) * live),
		muzzles: lit * live
	};
}
