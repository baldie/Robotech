// How an Invid Shock Trooper moves (#3246): each act a pose for a moment in it, worked
// out from nothing but how far through it is, so it looks the same every time. Heavier
// than the Scout: slow to start, its weight over the foot it stands on, and a long wind-up
// before anything that hurts. Nothing here knows of a fight. Every number is a guess
// (taste: pacing, silhouettes), not yet seen by David.
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import {
	createTrooperLegs,
	type BodyMove,
	type FootPlace,
	type TrooperLegs
} from './shockTrooperLegs';
import type { Side, TrooperModel } from './shockTrooperModel';

type Turn = readonly [x: number, y: number, z: number];
/** An arm, radians from how it stands; the other is its mirror. */
export interface ArmPose {
	/** The upper arm at the shoulder: swung back (above 0) or ahead, turned in or out, raised out to its side (above 0). */
	readonly arm: Turn;
	/** The forearm at the elbow, the same way. */
	readonly fore: Turn;
	/** Its three claws: curled in above 0, spread below. */
	readonly claws: number;
}
export interface TrooperPose {
	/** Where the whole machine has gone from where it began: m ahead of it, and radians to its left. */
	readonly ahead: number;
	readonly turned: number;
	readonly body: BodyMove;
	readonly feet: Readonly<Record<Side, FootPlace>>;
	readonly arms: Readonly<Record<Side, ArmPose>>;
	/** Both guns' tilt at their mounts, radians: down from how they stand is above 0. */
	readonly guns: number;
	/** The eye, turned to its left, and its light and the guns' (0 to 1). */
	readonly look: number;
	readonly eye: number;
	readonly muzzles: number;
}

/** Each act and how long it lasts (s), in the order the show plays them. */
export const ACTS = {
	stand: 4,
	notice: 2.8,
	walk: 7.4,
	turn: 3.6,
	run: 3.2,
	back: 3.6,
	claw: 2.6,
	fire: 3.4,
	hit: 1.2,
	hurt: 4,
	down: 1.7,
	wreck: 3,
	rise: 2.2
} as const;
export type TrooperAct = keyof typeof ACTS;
export const TROOPER_ACTS = Object.keys(ACTS) as TrooperAct[];
/** What it does with its guns on or, without them, the rest. */
export const actsOf = (guns: boolean): readonly TrooperAct[] =>
	TROOPER_ACTS.filter((act) => guns || act !== 'fire');

const TURN = 2 * Math.PI;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (k: number) => Math.min(1, Math.max(0, k));
const smooth = (k: number) => clamp(k) ** 2 * (3 - 2 * clamp(k));
/** 0 until `from`, 1 after `to`, eased between. */
const step = (k: number, from: number, to: number) => smooth((k - from) / (to - from));
/** Up at `on`, down at `off`, each in `ease`. */
const held = (k: number, on: number, off: number, ease: number) =>
	step(k, on, on + ease) * (1 - step(k, off - ease, off));
const mixed = (a: Turn, b: Turn, k: number): Turn => [
	mix(a[0], b[0], k),
	mix(a[1], b[1], k),
	mix(a[2], b[2], k)
];
const armMix = (a: ArmPose, b: ArmPose, k: number): ArmPose => ({
	arm: mixed(a.arm, b.arm, k),
	fore: mixed(a.fore, b.fore, k),
	claws: mix(a.claws, b.claws, k)
});

const EASY: ArmPose = { arm: [0, 0, 0], fore: [0, 0, 0], claws: 0 };
/** Wide and ready: arms bowed out, claws spread. */
const WIDE: ArmPose = { arm: [-0.12, 0, 0.1], fore: [-0.35, 0, 0.3], claws: -0.22 };
/** The arm that strikes: right up ahead of its gun where you can see it, then down in front. */
const RAISED: ArmPose = { arm: [-1.1, 0, -0.1], fore: [-0.6, 0.3, 0], claws: -0.3 };
const STRUCK: ArmPose = { arm: [-0.6, -0.1, 0.08], fore: [0.35, 0, 0], claws: 0.2 };
/** The other the while, held back. */
const GUARD: ArmPose = { arm: [0.12, 0, 0.05], fore: [-0.25, 0, 0.1], claws: 0.12 };
/** Let go: hanging. */
const LIMP: ArmPose = { arm: [-0.05, 0, 0.1], fore: [0.12, 0, 0.3], claws: 0 };
/** The guns brought down level, radians from how they stand up over its shoulders. */
const LEVEL = 0.31;

const STILL: Readonly<Record<Side, FootPlace>> = { L: {}, R: {} };
const POSE: TrooperPose = {
	ahead: 0,
	turned: 0,
	body: {},
	feet: STILL,
	arms: { L: EASY, R: EASY },
	guns: 0,
	look: 0,
	eye: 0.8,
	muzzles: 0
};

/** A way across the ground: how far along it at `k` (0 to 1) and how many footfalls it takes. */
interface Gait {
	readonly go: (k: number) => { readonly ahead: number; readonly turned: number };
	readonly steps: number;
	/** How much of a step a foot is in the air, and how high it goes (m). */
	readonly air: number;
	readonly high: number;
}
/**
 * The feet of something going along `gait`: each comes down where the body will be over it
 * halfway through its stand, and stays there until its next step, so it cannot slide.
 */
export function feetOf({ go, steps, air, high }: Gait, k: number): Record<Side, FootPlace> {
	const now = go(k);
	const foot = (late: 0 | 1): FootPlace => {
		// This foot's steps are every other one; each lifts at `lift(n)` and lands `air` later.
		const lift = (n: number) => (2 * n + late + 1 - air) / (steps + 1);
		const land = (n: number) => lift(n) + air / (steps + 1);
		const count = Math.ceil((steps - late) / 2);
		const mark = (n: number) =>
			n < 0 ? go(0) : n >= count - 1 ? go(1) : go((land(n) + lift(n + 1)) / 2);
		let n = -1;
		while (n + 1 < count && k >= lift(n + 1)) n++;
		const over = n < 0 ? 1 : clamp((k - lift(n)) / (land(n) - lift(n)));
		const [from, to] = [mark(n - 1), mark(n)];
		const e = smooth(over);
		const at = { ahead: mix(from.ahead, to.ahead, e), turned: mix(from.turned, to.turned, e) };
		// As the body, that has moved and turned meanwhile, has it.
		const by = at.turned - now.turned;
		const gone = at.ahead - now.ahead;
		return {
			x: gone * Math.sin(-now.turned),
			z: gone * Math.cos(now.turned),
			yaw: by,
			up: high * Math.sin(Math.PI * over),
			hang: 0.22 * Math.sin(Math.PI * over) ** 2
		};
	};
	return { L: foot(0), R: foot(1) };
}

/** Easing into a walk and out of it, and flat out between. */
const pace = (k: number, ease: number) => {
	const v = 1 / (1 - ease);
	if (k < ease) return (v * k * k) / (2 * ease);
	if (k > 1 - ease) return 1 - (v * (1 - k) ** 2) / (2 * ease);
	return v * (k - ease / 2);
};
/** How far it walks out and runs back, m. */
export const FAR = 5;
const GAITS = {
	walk: {
		go: (k: number) => ({ ahead: FAR * pace(k, 0.3), turned: 0 }),
		steps: 11,
		air: 0.8,
		high: 0.34
	},
	turn: {
		go: (k: number) => ({ ahead: FAR, turned: Math.PI * pace(k, 0.12) }),
		steps: 8,
		air: 0.8,
		high: 0.3
	},
	run: {
		go: (k: number) => ({ ahead: FAR * (1 - pace(k, 0.3)), turned: Math.PI }),
		steps: 9,
		air: 0.92,
		high: 0.36
	},
	back: {
		go: (k: number) => ({ ahead: 0, turned: Math.PI * (1 + pace(k, 0.12)) }),
		steps: 8,
		air: 0.8,
		high: 0.3
	}
} satisfies Partial<Record<TrooperAct, Gait>>;

function going(act: keyof typeof GAITS, k: number): TrooperPose {
	const gait: Gait = GAITS[act];
	const { ahead, turned } = gait.go(k);
	const under = Math.min(step(k, 0, 0.12), 1 - step(k, 0.88, 1));
	// One beat a footfall: over a planted foot at each whole one.
	const beat = k * (gait.steps + 1);
	const sway = Math.sin((beat - 0.5) * Math.PI) * under;
	const fast = act === 'run' ? 1 : 0;
	const strides = act === 'walk' || fast ? 1 : 0.35;
	const bob = Math.cos(beat * TURN) * under;
	const arm = (side: 1 | -1): ArmPose => {
		const swing = side * sway * mix(0.2, 0.34, fast) * strides;
		return armMix(
			{
				arm: [swing * 0.6 - 0.12 * under, 0, 0.14 * under],
				fore: [swing * 0.5 - 0.3 * under, 0, 0.14 * under],
				claws: 0.06 * under
			},
			{ arm: [swing * 0.45 - 0.25, 0, 0.13], fore: [swing * 0.4 - 0.5, 0, 0.25], claws: -0.2 },
			fast * under
		);
	};
	return {
		...POSE,
		ahead,
		turned,
		body: {
			// Down as its weight lands, over the foot that has it.
			up: -mix(0.1, 0.14, fast) * under + mix(0.035, 0.07, fast) * bob,
			side: 0.13 * sway * (1 - 0.4 * fast),
			ahead: 0.1 * fast * under,
			pitch: mix(0.05, 0.12, fast) * under - 0.025 * bob,
			yaw: -0.07 * sway * strides,
			roll: 0.05 * sway
		},
		feet: feetOf(gait, k),
		arms: { L: arm(1), R: arm(-1) },
		guns: 0.05 * bob + 0.08 * fast * under,
		look: act === 'walk' || fast ? 0 : 0.4 * under,
		eye: mix(0.8, 1, fast * under)
	};
}

/** A leg and an arm on the ground: how the thigh and the shin have turned, radians from how they stand. */
interface Lying {
	readonly thigh: Turn;
	readonly shin: number;
	readonly arm: ArmPose;
}
/**
 * How it lies: its legs gone from under it, swept out and back, on its belly with its arms
 * before it. Found by a search for what rests on the ground and passes through nothing;
 * `shockTrooper.test.ts` holds it to that.
 */
const LIES: { readonly body: BodyMove } & Readonly<Record<Side, Lying>> = {
	body: { ahead: 0.2, pitch: 0.16, roll: 0.1 },
	L: {
		thigh: [0.53, 1.23, 1.4],
		shin: -0.45,
		arm: { arm: [-0.01, -0.23, 0.39], fore: [-0.52, 0.45, -0.36], claws: 0 }
	},
	R: {
		thigh: [0.37, 1.36, 1.48],
		shin: -0.43,
		arm: { arm: [-0.32, -0.01, 0.35], fore: [-0.55, -0.03, -0.09], claws: 0 }
	}
};
/** How high its body is as it falls, evenly from first to last (m from how it stands): its lowest part is always on the ground. */
const DROP = [
	-0.2, -0.148, -0.128, -0.143, -0.193, -0.277, -0.395, -0.545, -0.726, -0.934, -1.168, -1.422,
	-1.691, -1.973, -2.264, -2.56, -2.829
];

/** `act`, `k` (0 to 1) of the way through; every one starts as the last one ends. */
export function poseAt(act: TrooperAct, k: number): TrooperPose {
	const s = k * ACTS[act];
	switch (act) {
		case 'stand': {
			const ends = Math.min(step(k, 0, 0.1), 1 - step(k, 0.9, 1));
			const breath = Math.sin((s / 2) * TURN) * ends;
			const arm: ArmPose = {
				arm: [0.03 * breath, 0, 0.03 * breath],
				fore: [0.04 * breath, 0, 0],
				claws: 0.08 * breath
			};
			return {
				...POSE,
				body: { up: 0.03 * breath - 0.03 * ends, pitch: -0.02 * breath },
				arms: { L: arm, R: arm },
				guns: 0.02 * breath,
				look: 0.6 * Math.sin(k * TURN) * ends,
				eye: 0.8 - 0.35 * Math.sin(k * TURN) ** 2 * ends
			};
		}
		case 'notice': {
			// A start, then dead still, eye full on you, arms bowed out.
			const start = Math.exp(-((s - 0.3) ** 2) / 0.02);
			const up = held(k, 0.06, 1, 0.12);
			const arm = armMix(EASY, WIDE, up);
			return {
				...POSE,
				body: { up: 0.02 * up - 0.05 * start, ahead: -0.12 * up, pitch: -0.17 * up - 0.03 * start },
				arms: { L: arm, R: arm },
				guns: 0.17 * up,
				look: 0,
				eye: mix(0.8, 1, up)
			};
		}
		case 'walk':
		case 'turn':
		case 'run':
		case 'back':
			return going(act, k);
		case 'claw': {
			const up = step(k, 0.04, 0.34) * (1 - step(k, 0.5, 0.6));
			const down = step(k, 0.5, 0.6) * (1 - step(k, 0.72, 1));
			const jolt = Math.exp(-(((k - 0.61) / 0.03) ** 2));
			return {
				...POSE,
				body: {
					up: 0.02 * up - 0.12 * down - 0.05 * jolt,
					side: -0.08 * up + 0.06 * down,
					ahead: -0.14 * up + 0.2 * down,
					pitch: -0.12 * up + 0.24 * down + 0.03 * jolt,
					yaw: 0.2 * up - 0.24 * down,
					roll: 0.05 * up
				},
				arms: {
					L: armMix(armMix(EASY, RAISED, up), STRUCK, down),
					R: armMix(EASY, GUARD, Math.max(up, down))
				},
				guns: 0.1 * down,
				eye: mix(0.8, 1, Math.max(up, down))
			};
		}
		case 'fire': {
			// Down level together and braced, a glow that grows, then two shots.
			const aim = held(k, 0, 1, 0.16);
			const shots = [0.52, 0.68].map((at) => (k < at ? 0 : Math.exp(-(k - at) * 22)));
			const kick = shots[0]! + shots[1]!;
			const charge = 0.55 * step(k, 0.2, 0.5) * (1 - step(k, 0.7, 0.8));
			const arm = armMix(EASY, { arm: [0.05, 0, -0.08], fore: [-0.15, 0, 0.2], claws: 0.12 }, aim);
			return {
				...POSE,
				body: {
					up: -0.14 * aim - 0.05 * kick,
					ahead: 0.05 * aim - 0.16 * kick,
					pitch: -0.13 * kick
				},
				arms: { L: arm, R: arm },
				guns: LEVEL * aim - 0.13 * kick,
				eye: 1,
				muzzles: clamp(charge + kick * 1.4)
			};
		}
		case 'hit': {
			const struck = k < 0.06 ? k / 0.06 : Math.exp(-(k - 0.06) * 5) * (1 - step(k, 0.7, 1));
			return {
				...POSE,
				body: {
					up: -0.08 * struck,
					ahead: -0.26 * struck,
					pitch: -0.22 * struck,
					yaw: 0.16 * struck,
					roll: 0.09 * struck
				},
				arms: {
					L: armMix(EASY, { arm: [-0.3, 0, 0.45], fore: [-0.5, 0, 0.1], claws: -0.3 }, struck),
					R: armMix(EASY, { arm: [-0.1, 0, 0.3], fore: [-0.3, 0, 0], claws: -0.3 }, struck)
				},
				guns: -0.12 * struck,
				look: -0.3 * struck,
				eye: 0.8 - 0.5 * struck
			};
		}
		case 'hurt':
			return hurtAt(s, step(k, 0, 0.18));
		case 'down': {
			const hurt = hurtAt(ACTS.hurt, 1);
			const fall = clamp(k) ** 2.2;
			return fallen(hurt, fall, 0.05 * Math.sin(Math.PI * step(k, 0.92, 1)));
		}
		case 'wreck':
			return fallen(hurtAt(ACTS.hurt, 1), 1, 0);
		case 'rise':
			// Back up the way it fell, then well again.
			return k < 0.72
				? fallen(hurtAt(ACTS.hurt, 1), 1 - smooth(k / 0.72), 0)
				: hurtAt(ACTS.hurt, 1 - step(k, 0.72, 1));
	}
}

/** Badly hurt: sunk to one side, an arm dead, a gun fallen, its eye failing. `far`: how far into it. */
function hurtAt(s: number, far: number): TrooperPose {
	const heave = Math.sin((s / 1.6) * TURN) * far;
	const fails = Math.sin(s * 27) * Math.sin(s * 11) > 0.3 ? 0.55 : 0;
	return {
		...POSE,
		body: {
			up: (-0.2 + 0.03 * heave) * far,
			side: 0.1 * far,
			ahead: 0.03 * far,
			pitch: (0.14 - 0.03 * heave) * far,
			roll: -0.13 * far
		},
		arms: {
			L: armMix(EASY, LIMP, far),
			R: armMix(EASY, { arm: [0.05, 0, 0.12], fore: [-0.2, 0, 0], claws: 0.1 }, far)
		},
		guns: 0.24 * far,
		look: 0.12 * heave,
		eye: mix(0.8, 0.6, far) * (1 - fails * far)
	};
}

/** How high its body is, `fall` of the way down. */
function dropped(fall: number): number {
	const at = clamp(fall) * (DROP.length - 1);
	const n = Math.min(DROP.length - 2, Math.floor(at));
	return mix(DROP[n]!, DROP[n + 1]!, at - n);
}

/** `from`, let fall by `fall` (1 is on the ground). */
function fallen(from: TrooperPose, fall: number, bounce: number): Fallen {
	const body = Object.fromEntries(
		(['side', 'ahead', 'pitch', 'yaw', 'roll'] as const).map((key) => [
			key,
			mix(from.body[key] ?? 0, LIES.body[key] ?? 0, fall)
		])
	) as BodyMove;
	return {
		...from,
		body: { ...body, up: dropped(fall) + bounce },
		arms: { L: armMix(from.arms.L, LIES.L.arm, fall), R: armMix(from.arms.R, LIES.R.arm, fall) },
		guns: mix(from.guns, 0, fall),
		look: 0,
		eye: from.eye * (1 - fall),
		fallen: fall,
		stood: from.body
	};
}
interface Fallen extends TrooperPose {
	readonly fallen: number;
	/** How its body was as its legs went. */
	readonly stood: BodyMove;
}

/** The furthest its body comes down to keep its feet on the ground, m. */
const DIP = 0.6;
/** `pose`'s body, let down just as far as both legs need to reach their feet. */
function within(legs: TrooperLegs, { body, feet }: TrooperPose): BodyMove {
	const at = (dip: number): BodyMove => ({ ...body, up: (body.up ?? 0) - dip });
	const reach = (dip: number) =>
		(['L', 'R'] as const).every((side) => legs.stand(side, at(dip), feet[side]));
	if (reach(0)) return body;
	let [short, far] = [0, DIP];
	for (let n = 0; n < 9; n++) {
		const dip = (short + far) / 2;
		if (reach(dip)) far = dip;
		else short = dip;
	}
	return at(far);
}

/** Puts `model` as `pose` has it. Its place on the ground (`ahead`, `turned`) is the caller's. */
export function strike(model: TrooperModel, pose: TrooperPose, legs: TrooperLegs): void {
	const { fallen: fall = 0, stood = within(legs, pose) } = pose as Partial<Fallen>;
	const body = fall > 0 ? pose.body : stood;
	model.shift(body.side ?? 0, body.up ?? 0, body.ahead ?? 0);
	model.turn('Body', body.pitch ?? 0, body.yaw ?? 0, body.roll ?? 0);
	model.turn('Eye', 0, pose.look);
	model.glow('eye', pose.eye);
	model.glow('muzzles', pose.muzzles);
	for (const side of ['L', 'R'] as const) {
		const { arm, fore, claws } = pose.arms[side];
		model.turn(`Arm.${side}`, ...arm);
		model.turn(`Fore.${side}`, ...fore);
		for (const claw of ['Claw1', 'Claw2', 'Claw3'] as const) model.turn(`${claw}.${side}`, claws);
		model.turn(`Gun.${side}`, pose.guns);
		legs.stand(side, stood, pose.feet[side]);
		if (fall > 0) sprawl(model, side, fall);
	}
}

const LEG = ['Thigh', 'Shin', 'Toe', 'Heel'] as const;
/** Slides a leg from however it stands to how it lies, `fall` of the way. */
function sprawl(model: TrooperModel, side: Side, fall: number): void {
	const from = LEG.map((n) => model.joint(`${n}.${side}`).clone());
	model.turn(`Thigh.${side}`, ...LIES[side].thigh);
	model.turn(`Shin.${side}`, LIES[side].shin);
	model.turn(`Toe.${side}`, 0);
	model.turn(`Heel.${side}`, 0);
	LEG.forEach((n, i) => {
		const joint = `${n}.${side}` as const;
		model.set(joint, Quaternion.Slerp(from[i]!, model.joint(joint), fall));
	});
}

export { createTrooperLegs };
