// How a Shock Trooper holds itself in a fight (#3425, #3732): breaking out of the ground,
// walking on its legs, flying on its back thruster, bringing its guns down level, its kick,
// digging in, and slumped over where it was killed. The model preview's acts
// (./shockTrooperMoves) stay as they are; this is the game's own, worked out from what core
// says it is doing. Every number is a guess (taste: pacing, silhouettes), not yet seen by David.
import { clamp, mix, step, type FootPlace } from './jointedMoves';
import { NO_REGARD, type Regard } from './regard';
import type { Side } from './shockTrooperModel';
import type { ArmPose, TrooperPose } from './shockTrooperMoves';

export interface TrooperLiving {
	/** How far out it is, 0 under the ground to 1 stood on its feet, and whether it is on its way out rather than in. */
	readonly out: number;
	readonly climbs: boolean;
	/** Strides walked so far (0 when standing/buried), and how fast it walks (0 to 1). */
	readonly steps?: number;
	readonly walk?: number;
	/** Where its feet are (./trooperFeet), in the model's own metres. Absent: under it. */
	readonly feet?: Readonly<Record<Side, FootPlace>>;
	/** How far into its flight pose it is, 0 on its feet to 1 in the air (#3732). */
	readonly air?: number;
	/** Its guns: 0 as they ride, 1 level; the kick of a pair, 1 to 0; and the light in their mouths. */
	readonly aim: number;
	readonly kick: number;
	readonly lit: number;
	/** Just hurt, 1 to 0; and how far it has slumped, 0 to 1. */
	readonly struck: number;
	readonly fallen: number;
	/** Its eye turned to its left, radians. */
	readonly look: number;
	/** Each arm's part in what the Regis says through it, 0 to 1 (#3916). */
	readonly says?: { readonly L: number; readonly R: number };
	/** Its left claw out for somebody, or with them in it, 0 to 1 (#4073). */
	readonly grip?: number;
	/** What its eye is on, and how an order takes it (#4060). */
	readonly regard?: Regard;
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
const REACHES: ArmPose = { arm: [-0.75, 0, 0.18], fore: [-0.05, 0.15, 0], claws: -0.3 };
/** Down either side of it, its weight on them as it heaves itself up. */
const HEAVES: ArmPose = { arm: [-0.3, 0, 0.16], fore: [0.25, 0, 0.12], claws: 0.2 };
/** Standing easy: claws slightly bowed, ready to stride or raise guns. */
const RESTS: ArmPose = { arm: [-0.14, 0, 0.16], fore: [-0.1, 0, 0.08], claws: 0.08 };
/** Drawn in under its guns as they come down past its shoulders. */
const BRACED: ArmPose = { arm: [-0.14, 0, 0.12], fore: [-0.12, 0, 0.06], claws: 0.12 };
/** Swept back slightly in flight (#3732). */
const FLOWN: ArmPose = { arm: [0.02, 0, 0.16], fore: [-0.15, 0, 0.12], claws: 0.15 };
/** Held out before it, claws open, as the Regis speaks through it (#3916). */
const OFFERS: ArmPose = { arm: [-0.56, 0, 0.1], fore: [-0.1, 0.1, 0.04], claws: -0.3 };
/** Its left hand turned round to the front, whoever it has hold of between the ends of its claws and clear of the shell (#4073). */
const GRIPS: ArmPose = { arm: [-0.7, -0.3, 0.1], fore: [-0.1, 0.8, 0.04], claws: -0.3 };
/** With nobody to lead it its claws hang; startled, they are drawn up and shut. */
const DROOPS: ArmPose = { arm: [0.06, 0, 0.06], fore: [0.08, 0, 0.1], claws: -0.12 };
const SHIES: ArmPose = { arm: [-0.3, 0, 0.04], fore: [-0.35, 0, 0.15], claws: 0.2 };
/** How much of the way its shell goes round after its eye. */
const TURNS = 0.35;
const LIMP: ArmPose = { arm: [-0.18, 0, -0.04], fore: [-0.15, 0, 0.38], claws: 0 };
/** The guns brought down level, radians (./shockTrooperMoves `fire`). */
const LEVEL = 0.31;

/** A foot in flight: back under it, its toe and spur hanging. */
const flownFoot = ({ x = 0, z = 0, yaw = 0, up = 0, hang = 0 }: FootPlace, air: number) => ({
	x: mix(x, 0, air),
	z: mix(z, -0.21, air),
	yaw: mix(yaw, 0, air),
	up: mix(up, 0.16, air),
	hang: mix(hang, 0.3, air)
});

export function liveAt(now: TrooperLiving): TrooperPose {
	const { out, climbs, aim, kick, lit, struck, fallen } = now;
	const stood = step(out, 0.92, 1);
	const g = stood === 1 ? (now.regard ?? NO_REGARD) : NO_REGARD;
	const look = mix(now.look, g.eye - TURNS * g.head, g.on);
	const air = clamp(now.air ?? 0) * stood;
	const walk = clamp(now.walk ?? 0) * stood * (1 - air) * (1 - fallen);
	const steps = now.steps ?? 0;

	// Arms first, then the heave; going in, it only folds itself down after them.
	const heave = climbs ? step(out, 0.3, 0.65) * (1 - step(out, 0.75, 1)) : 0;
	const reach = climbs ? 1 - step(out, 0.3, 0.6) : 0.7 * (1 - step(out, 0.1, 0.9));
	const held = arm(arm(RESTS, HEAVES, heave), REACHES, reach);

	// Walking stride beat: over a planted foot at each whole stride.
	const sway = Math.sin((steps + 0.5) * Math.PI) * walk;
	const bob = Math.cos(steps * 2 * Math.PI) * walk;
	const armFor = (side: 1 | -1): ArmPose => {
		const swing = side * sway * 0.22;
		const striding: ArmPose = {
			arm: [held.arm[0] + swing * 0.6, held.arm[1], held.arm[2] + 0.04 * walk],
			fore: [held.fore[0] + swing * 0.5 - 0.18 * walk, held.fore[1], held.fore[2]],
			claws: held.claws
		};
		const carried = arm(arm(striding, FLOWN, air), BRACED, aim * (1 - air));
		const said = now.says?.[side === 1 ? 'L' : 'R'] ?? 0;
		const told = arm(arm(carried, BRACED, 0.8 * g.heed), DROOPS, g.lost);
		const offered = arm(arm(told, SHIES, g.start), OFFERS, said);
		return arm(arm(offered, GRIPS, side === 1 ? (now.grip ?? 0) : 0), LIMP, fallen);
	};

	const live = 1 - fallen;
	return {
		ahead: 0,
		turned: 0,
		body: {
			up:
				(-0.04 * walk +
					0.03 * bob +
					0.05 * air -
					0.1 * aim * (1 - air) -
					0.05 * kick -
					0.06 * struck -
					0.06 * g.lost -
					0.05 * g.start) *
					live -
				0.22 * fallen,
			side: 0.13 * sway * live,
			ahead:
				(0.08 * walk + 0.11 * air + 0.07 * aim - 0.21 * kick - 0.16 * struck) * live +
				0.13 * fallen,
			pitch:
				(0.06 * walk -
					0.02 * bob +
					0.14 * air +
					0.16 * heave -
					0.1 * reach -
					0.13 * kick -
					0.12 * struck +
					0.07 * g.lost -
					0.08 * g.start) *
					live +
				0.36 * fallen,
			yaw: (-0.05 * sway + 0.08 * struck + TURNS * g.head) * live,
			roll: (0.04 * sway + 0.06 * struck) * live + 0.05 * fallen
		},
		feet: {
			L: flownFoot(now.feet?.L ?? {}, air * live),
			R: flownFoot(now.feet?.R ?? {}, air * live)
		},
		arms: { L: armFor(1), R: armFor(-1) },
		guns: (0.04 * bob + LEVEL * aim * (1 - air) - 0.13 * kick) * live + 0.28 * fallen,
		look: look * live,
		eye: clamp((0.75 + 0.25 * Math.max(aim, air) - 0.4 * struck - 0.35 * g.lost) * live),
		muzzles: lit * live
	};
}
