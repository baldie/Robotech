// How a Royal Command Battloid moves (#3427): each act a pose for a moment in it, worked
// out from nothing but how far through it is, so it looks the same every time. Quick on its
// feet for its size, and at home in the air: it flies on two balls of thrust with its legs
// straight out behind. The moves its fight will want (#3432) are here to be looked at: the
// arm that points the others at you, both shields up in front, the pods that open before
// the missiles go, and the gun arm that comes half up and sinks again.
// Nothing here knows of a fight: ./royalLive builds the game's own poses of these. Every number is a guess (taste: pacing, silhouettes),
// not yet seen by David.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import {
	clamp,
	feetOf,
	held,
	mix,
	pace,
	smooth,
	step,
	type BodyMove,
	type FootPlace,
	type Gait
} from './jointedMoves';
import { createRoyalLegs, type RoyalLegs } from './royalLegs';
import { ROYAL_JOINTS, type RoyalJoint, type RoyalModel } from './royalModel';

type Side = 'L' | 'R';
/**
 * A limb, radians from how it stands: rolled about its own length (its outside brought to
 * the front above 0), then back (above 0) or forward, then out to its side (above 0).
 */
type Limb = readonly [back: number, roll: number, out: number];
/** An arm; the other is its mirror. */
export interface ArmPose {
	readonly arm: Limb;
	readonly fore: Limb;
	readonly hand: Limb;
	/** How far its fingers are opened out straight, and the one it points with. */
	readonly fingers: number;
	readonly index: number;
}
/** A leg off the ground, radians from how it stands. */
interface LegPose {
	readonly thigh: Limb;
	readonly shin: number;
	readonly foot: number;
}
export interface RoyalPose {
	/** Where the whole machine has gone from where it began: m ahead of it, and radians to its left. */
	readonly ahead: number;
	readonly turned: number;
	readonly body: BodyMove;
	readonly feet: Readonly<Record<Side, FootPlace>>;
	/** How far its legs are let go of the ground (0 to 1), and how they hang then. */
	readonly aloft: number;
	readonly legs: Readonly<Record<Side, LegPose>>;
	readonly arms: Readonly<Record<Side, ArmPose>>;
	/** Its head: down above 0, and to its left. */
	readonly head: readonly [down: number, left: number];
	/** How far the pods on its back are open (0 to 1). */
	readonly pods: number;
	/** Its lights, 0 to 1: the eye, the cannon, the missiles in the pods and the balls of thrust. */
	readonly eye: number;
	readonly muzzle: number;
	readonly rounds: number;
	readonly thrust: number;
	/** How far it has fallen: 0 on its feet, 1 on its face. */
	readonly fallen: number;
}

/** Each act and how long it lasts (s), in the order the show plays them. */
export const ACTS = {
	stand: 5,
	walk: 6,
	turn: 3.6,
	run: 3.4,
	back: 3.6,
	fire: 4.2,
	waver: 3.6,
	point: 3.4,
	guard: 3.2,
	pods: 4.6,
	takeoff: 2.6,
	hover: 4,
	fly: 4.4,
	wheel: 2.6,
	return: 4.4,
	settle: 2.6,
	land: 2.8,
	hit: 1.3,
	hurt: 4,
	down: 2.3,
	wreck: 4,
	rise: 3.6
} as const;
export type RoyalAct = keyof typeof ACTS;
export const ROYAL_ACTS = Object.keys(ACTS) as RoyalAct[];

const TURN = 2 * Math.PI;
const mixed = (a: Limb, b: Limb, k: number): Limb => [
	mix(a[0], b[0], k),
	mix(a[1], b[1], k),
	mix(a[2], b[2], k)
];
export const armMix = (a: ArmPose, b: ArmPose, k: number): ArmPose => ({
	arm: mixed(a.arm, b.arm, k),
	fore: mixed(a.fore, b.fore, k),
	hand: mixed(a.hand, b.hand, k),
	fingers: mix(a.fingers, b.fingers, k),
	index: mix(a.index, b.index, k)
});
const legMix = (a: LegPose, b: LegPose, k: number): LegPose => ({
	thigh: mixed(a.thigh, b.thigh, k),
	shin: mix(a.shin, b.shin, k),
	foot: mix(a.foot, b.foot, k)
});
/** `body` with `by` of `to` added. */
export const with_ = (body: BodyMove, to: BodyMove, by: number): BodyMove => {
	const sum = (k: keyof BodyMove) => (body[k] ?? 0) + (to[k] ?? 0) * by;
	return {
		side: sum('side'),
		up: sum('up'),
		ahead: sum('ahead'),
		pitch: sum('pitch'),
		yaw: sum('yaw'),
		roll: sum('roll')
	};
};

const REST: Limb = [0, 0, 0];
const EASY: ArmPose = { arm: REST, fore: REST, hand: REST, fingers: 0, index: 0 };
export const arm = (
	upper: Limb,
	fore: Limb,
	{ hand = REST, fingers = 0, index = fingers }: Partial<Omit<ArmPose, 'arm' | 'fore'>> = {}
): ArmPose => ({ arm: upper, fore, hand, fingers, index });

/** The cannon out level in front, and half way there. */
export const LEVEL: ArmPose = arm([-0.75, 0, 0.12], [-0.8, 0, -0.1]);
export const HALF: ArmPose = arm([-0.36, 0, 0.1], [-0.5, 0, 0]);
/** The other arm while the cannon is out: held back, its shield across. */
export const BRACE: ArmPose = arm([0.18, 0, 0.12], [-0.7, 0, 0]);
/** Pointing: the arm right out, one finger with it. */
export const POINT: ArmPose = arm([-1.05, 0, 0.16], [-0.5, 0, -0.12], {
	hand: [0, 0, -0.1],
	fingers: 0.1,
	index: 0.55
});
/** Calling (#4060): the same arm straight up over its shoulder, its hand open. */
export const SUMMON: ArmPose = arm([-2.5, 0, 0.3], [-0.25, 0, 0], { fingers: 0.45 });
/** Both arms up in front with the outsides of their shields to whatever is coming. */
export const GUARD: ArmPose = arm([-1.2, 0.5, 0.1], [-1.7, -1.65, 0.15]);
/** In the air: a little out and back, and swept back at speed. */
const SPREAD: ArmPose = arm([0.12, 0, 0.3], [-0.28, 0, 0], { fingers: 0.2 });
const SWEPT: ArmPose = arm([0.3, 0, 0.1], [-0.12, 0, 0]);
/** Thrown out by a blow, let go, and flung out under it as it lies. */
const FLUNG: ArmPose = arm([-0.3, 0, 0.35], [-0.4, 0, 0], { fingers: 0.4 });
export const LIMP: ArmPose = arm([-0.12, 0, 0.02], [-0.05, 0, 0], { fingers: 0.25 });
const LIES: Readonly<Record<Side, ArmPose>> = {
	L: arm([-0.25, -0.38, 0.66], [-0.24, -0.07, 0], { fingers: 0.35 }),
	R: arm([-0.11, 0.23, 0.26], [-0.18, -0.21, 0], { fingers: 0.2 })
};

/** Hanging in the air, one leg drawn up a little; straight out behind; and let go as it lies. */
const HANG: Readonly<Record<Side, LegPose>> = {
	L: { thigh: [-0.3, 0, 0.05], shin: 0.42, foot: 0.12 },
	R: { thigh: [0.02, 0, 0.04], shin: 0.2, foot: 0.2 }
};
const TRAIL: LegPose = { thigh: [0.16, 0, 0.03], shin: 0.1, foot: 0.2 };
const SPRAWL: Readonly<Record<Side, LegPose>> = {
	L: { thigh: [0.03, 0, 0.15], shin: 0.13, foot: 0.05 },
	R: { thigh: [0.03, 0, 0.04], shin: 0.02, foot: 0.02 }
};

const STILL: Readonly<Record<Side, FootPlace>> = { L: {}, R: {} };
const POSE: RoyalPose = {
	ahead: 0,
	turned: 0,
	body: {},
	feet: STILL,
	aloft: 0,
	legs: HANG,
	arms: { L: EASY, R: EASY },
	head: [0, 0],
	pods: 0,
	eye: 0.85,
	muzzle: 0,
	rounds: 0,
	thrust: 0,
	fallen: 0
};

/** How far it walks out and runs back, and how far and how high it flies (m). */
export const FAR = 7;
export const FLIGHT = { far: 10, high: 2.8 } as const;
const ROUND = { steps: 6, air: 0.8, high: 0.32 } as const;
const GAITS = {
	walk: {
		go: (k: number) => ({ ahead: FAR * pace(k, 0.2), turned: 0 }),
		steps: 7,
		air: 0.8,
		high: 0.4
	},
	turn: { go: (k: number) => ({ ahead: FAR, turned: Math.PI * pace(k, 0.15) }), ...ROUND },
	run: {
		go: (k: number) => ({ ahead: FAR * (1 - pace(k, 0.25)), turned: Math.PI }),
		steps: 7,
		air: 1,
		high: 0.26
	},
	back: {
		go: (k: number) => ({ ahead: 0, turned: Math.PI * (1 + pace(k, 0.15)) }),
		...ROUND
	}
} satisfies Partial<Record<RoyalAct, Gait>>;

function going(act: keyof typeof GAITS, k: number): RoyalPose {
	const gait: Gait = GAITS[act];
	const { ahead, turned } = gait.go(k);
	const under = Math.min(step(k, 0, 0.14), 1 - step(k, 0.86, 1));
	// One beat a footfall: over a planted foot at each whole one.
	const beat = k * (gait.steps + 1);
	const sway = Math.sin((beat - 0.5) * Math.PI) * under;
	const bob = Math.cos(beat * TURN) * under;
	const [walks, runs] = [act === 'walk', act === 'run'];
	const swing = runs ? 0.3 : walks ? 0.16 : 0.05;
	const armOf = (side: 1 | -1): ArmPose =>
		arm(
			[side * swing * sway + (runs ? 0.1 : 0) * under, 0, (runs ? 0.14 : 0.06) * under],
			[(runs ? -0.6 : -0.14) * under - Math.abs(swing * sway) * 0.4, 0, 0]
		);
	return {
		...POSE,
		ahead,
		turned,
		body: {
			up: (runs ? -0.17 : -0.16) * under + (runs ? 0.09 : 0.05) * bob,
			side: (runs ? 0.12 : walks ? 0.2 : 0.1) * sway,
			ahead: runs ? 0.12 * under : 0,
			pitch: (runs ? 0.07 : walks ? 0.05 : 0.02) * under - 0.012 * bob,
			yaw: walks || runs ? -0.07 * sway : 0,
			roll: walks || runs ? 0.03 * sway : 0
		},
		feet: feetOf(gait, k),
		arms: { L: armOf(1), R: armOf(-1) },
		// Its head stays on where it is going.
		head: [(runs ? -0.08 : -0.03) * under, walks || runs ? 0.07 * sway : 0.2 * under],
		eye: runs ? mix(0.85, 1, under) : 0.85
	};
}

/** Held up on its thrust, `s` seconds into any such stretch: it never hangs quite still. */
export const drift = (s: number): BodyMove => ({
	up: 0.12 * Math.sin(s * 1.7),
	side: 0.1 * Math.sin(s * 1.1),
	roll: 0.02 * Math.sin(s * 1.1 + 0.6),
	pitch: 0.015 * Math.sin(s * 1.3)
});
/** In the air: `speed` 0 hanging, 1 flat out; `wave` how much of its drift it has. */
export function flying(speed: number, s: number, wave: number): RoyalPose {
	const flicker = 0.94 + 0.06 * Math.sin(s * 23);
	const leg = (side: Side) => legMix(HANG[side], TRAIL, speed);
	const armAt = armMix(SPREAD, SWEPT, speed);
	return {
		...POSE,
		body: with_(
			{ up: FLIGHT.high + 0.4 * speed, pitch: mix(0.05, 1.05, speed) },
			drift(s),
			wave * (1 - 0.7 * speed)
		),
		aloft: 1,
		legs: { L: leg('L'), R: leg('R') },
		arms: { L: armAt, R: armAt },
		head: [mix(0.04, -0.3, speed), 0],
		eye: 1,
		thrust: flicker
	};
}

/** `act`, `k` (0 to 1) of the way through; every one starts as the last one ends. */
export function poseAt(act: RoyalAct, k: number): RoyalPose {
	const s = k * ACTS[act];
	switch (act) {
		case 'stand': {
			const ends = Math.min(step(k, 0, 0.12), 1 - step(k, 0.88, 1));
			const breath = Math.sin((s / 2.5) * TURN) * ends;
			const armOf = arm([0.02 * breath, 0, 0.02 * breath], [-0.04 * ends - 0.03 * breath, 0, 0], {
				fingers: 0.12 * ends + 0.08 * breath
			});
			return {
				...POSE,
				body: {
					up: 0.02 * breath - 0.05 * ends,
					yaw: 0.05 * Math.sin(k * TURN) * ends,
					pitch: 0.01 * breath
				},
				arms: { L: armOf, R: armOf },
				head: [0.03 * ends, 0.24 * Math.sin(k * TURN) * ends]
			};
		}
		case 'walk':
		case 'turn':
		case 'run':
		case 'back':
			return going(act, k);
		case 'fire': {
			// The cannon up and level, a light that swells in its mouth, then three shots.
			const aim = step(k, 0, 0.22) * (1 - step(k, 0.8, 1));
			const since = SHOTS.map((at) => (k < at ? Infinity : k - at));
			const kick = Math.max(...since.map((t) => Math.exp(-t * 26) * Math.min(1, t / 0.008)));
			const flash = Math.max(...since.map((t) => Math.exp(-t * 20)));
			const charge = 0.6 * step(k, 0.26, SHOTS[0]) * (1 - step(k, SHOTS[2], SHOTS[2] + 0.06));
			const recoil: ArmPose = {
				...LEVEL,
				arm: [LEVEL.arm[0] + 0.2 * kick, 0, LEVEL.arm[2]],
				fore: [LEVEL.fore[0] - 0.24 * kick, 0, LEVEL.fore[2]]
			};
			return {
				...POSE,
				body: {
					up: -0.2 * aim - 0.05 * kick,
					ahead: 0.12 * aim - 0.16 * kick,
					pitch: 0.03 * aim - 0.04 * kick,
					yaw: 0.16 * aim - 0.04 * kick
				},
				arms: { L: armMix(EASY, BRACE, aim), R: armMix(EASY, recoil, aim) },
				head: [0.03 * aim, -0.16 * aim],
				eye: mix(0.85, 1, aim),
				muzzle: Math.max(charge, flash)
			};
		}
		case 'waver': {
			// Half up, a moment's doubt, a little further, and down again without a shot.
			const up = step(k, 0.04, 0.3) * (1 - step(k, 0.66, 0.96));
			const more = held(k, 0.42, 0.68, 0.1);
			const doubt = held(k, 0.3, 0.72, 0.08) * Math.sin(s * 9) * 0.012;
			const gun = armMix(armMix(EASY, HALF, up), LEVEL, 0.22 * more);
			return {
				...POSE,
				body: { up: -0.07 * up, ahead: -0.08 * up, pitch: -0.025 * up, yaw: 0.06 * up },
				arms: {
					L: armMix(EASY, arm([0.06, 0, 0.05], [-0.2, 0, 0]), up),
					R: { ...gun, fore: [gun.fore[0] + doubt, 0, gun.fore[2]] }
				},
				// It looks at you, and then away.
				head: [0.05 * up + 0.12 * step(k, 0.62, 0.74) * (1 - step(k, 0.84, 1)), 0.1 * up],
				eye: 0.85 - 0.3 * up,
				muzzle: 0.28 * more
			};
		}
		case 'point': {
			const out = step(k, 0.04, 0.26) * (1 - step(k, 0.78, 1));
			const jab = Math.exp(-(((k - 0.3) / 0.04) ** 2));
			return {
				...POSE,
				body: {
					up: -0.08 * out,
					ahead: 0.1 * out + 0.06 * jab,
					pitch: 0.04 * out,
					yaw: -0.2 * out - 0.03 * jab
				},
				arms: {
					L: armMix(EASY, POINT, out),
					R: armMix(EASY, arm([0.16, 0, 0.1], [-0.35, 0, 0]), out)
				},
				head: [-0.02 * out, 0.2 * out],
				eye: mix(0.85, 1, out)
			};
		}
		case 'guard': {
			const up = step(k, 0.02, 0.2) * (1 - step(k, 0.78, 1));
			const blow = Math.exp(-(((k - 0.5) / 0.03) ** 2));
			// Out round its chest on the way.
			const way = armMix(EASY, GUARD, up);
			const [back, roll, out] = way.arm;
			const both: ArmPose = { ...way, arm: [back, roll, out + 2.8 * up * (1 - up)] };
			return {
				...POSE,
				body: {
					up: -0.42 * up - 0.06 * blow,
					ahead: 0.05 * up - 0.18 * blow,
					pitch: 0.1 * up - 0.03 * blow
				},
				arms: { L: both, R: both },
				head: [0.1 * up, 0]
			};
		}
		case 'pods': {
			// Bowed so that its back clears its head, the covers thrown open, then away they go.
			const bow = step(k, 0, 0.2) * (1 - step(k, 0.8, 1));
			const open = step(k, 0.18, 0.34) * (1 - step(k, 0.72, 0.86));
			const gone = held(k, 0.44, 0.68, 0.02);
			const beat = gone * Math.max(0, Math.sin((k - 0.44) * ACTS.pods * TURN * 5));
			const both = armMix(EASY, arm([0.22, 0, 0.16], [-0.5, 0, 0]), bow);
			return {
				...POSE,
				body: {
					up: -0.28 * bow - 0.05 * beat,
					ahead: 0.1 * bow + 0.05 * beat,
					pitch: 0.24 * bow + 0.02 * beat
				},
				arms: { L: both, R: both },
				head: [-0.14 * bow, 0],
				pods: open,
				eye: mix(0.85, 1, bow),
				rounds: open > 0.02 ? 0.55 + 0.45 * beat : 0
			};
		}
		case 'takeoff': {
			// Down on its knees, the thrust lit, and up.
			const crouch = step(k, 0, 0.3) * (1 - step(k, 0.36, 0.5));
			const rise = smooth((k - 0.34) / 0.66);
			const lit = step(k, 0.14, 0.3);
			return leaving(rise, crouch, lit, s, 0);
		}
		case 'hover':
			return flying(0, s, held(k, 0, 1, 0.15));
		case 'fly':
		case 'return': {
			const there = pace(k, 0.3);
			const speed = Math.min(step(k, 0, 0.3), 1 - step(k, 0.68, 1));
			const pose = flying(speed, s, 0);
			return act === 'fly'
				? { ...pose, ahead: FLIGHT.far * there }
				: { ...pose, ahead: FLIGHT.far * (1 - there), turned: Math.PI };
		}
		case 'wheel':
		case 'settle': {
			// Round on the spot, leaning into it.
			const lean = held(k, 0, 1, 0.35);
			const pose = flying(0, s, 0);
			const from = act === 'wheel' ? 0 : Math.PI;
			return {
				...pose,
				ahead: act === 'wheel' ? FLIGHT.far : 0,
				turned: from + Math.PI * smooth(k),
				body: with_(pose.body, { roll: -0.22, pitch: 0.12, up: 0.15 }, lean),
				head: [pose.head[0], 0.24 * lean]
			};
		}
		case 'land': {
			// Down on its thrust, feet first, and its knees take the last of it.
			const rise = 1 - smooth(k / 0.62);
			const give = step(k, 0.55, 0.68) * (1 - step(k, 0.72, 0.98));
			return leaving(rise, give, 1 - step(k, 0.6, 0.72), s, 0.5);
		}
		case 'hit': {
			const struck = k < 0.08 ? k / 0.08 : Math.exp(-(k - 0.08) * 5) * (1 - step(k, 0.7, 1));
			return {
				...POSE,
				body: {
					up: -0.08 * struck,
					ahead: -0.34 * struck,
					pitch: -0.14 * struck,
					yaw: 0.16 * struck,
					roll: 0.05 * struck
				},
				arms: { L: armMix(EASY, FLUNG, struck), R: armMix(EASY, FLUNG, struck * 0.6) },
				head: [-0.12 * struck, -0.2 * struck],
				eye: 0.85 - 0.5 * struck
			};
		}
		case 'hurt':
			return hurtAt(s, step(k, 0, 0.2));
		case 'down':
			// It hangs a moment, its knees go, and it comes down on its face.
			return fallen(clamp((k - 0.08) / 0.8) ** 2.4);
		case 'wreck':
			return fallen(1);
		case 'rise':
			return k < 0.75 ? fallen(1 - smooth(k / 0.75)) : hurtAt(ACTS.hurt, 1 - step(k, 0.75, 1));
	}
}
/** When its three shots go, of its firing move. */
export const SHOTS = [0.48, 0.58, 0.68] as const;

/** Going up or coming down: `rise` 0 on the ground, 1 in the air; `crouch` how far its knees give. */
export function leaving(
	rise: number,
	crouch: number,
	lit: number,
	s: number,
	reach: number
): RoyalPose {
	const air = flying(0, s, 0);
	const up = FLIGHT.high * rise;
	const loose = step(rise, 0.04, 0.55);
	const armAt = armMix(armMix(EASY, arm([0.3, 0, 0.16], [-0.45, 0, 0]), crouch), SPREAD, loose);
	const foot = { up, hang: 0.16 * loose };
	return {
		...air,
		body: { up: up - 0.52 * crouch, ahead: 0.04 * crouch, pitch: mix(0.05 * crouch, 0.05, loose) },
		feet: { L: foot, R: foot },
		aloft: loose,
		arms: { L: armAt, R: armAt },
		head: [mix(-0.06 * crouch, 0.04, loose) + reach * 0.3 * held(rise, 0, 1, 0.3), 0],
		eye: mix(0.85, 1, Math.max(lit, loose)),
		// A ball of it is there or it isn't: never a dim one.
		thrust: lit > 0.5 ? 0.94 + 0.06 * Math.sin(s * 23) : 0
	};
}

/** Badly hurt: sunk to its left, that arm dead, its cannon trailing, its eye failing. `far`: how far into it. */
function hurtAt(s: number, far: number): RoyalPose {
	const heave = Math.sin((s / 2) * TURN) * far;
	const fails = Math.sin(s * 27) * Math.sin(s * 11) > 0.3 ? 0.6 : 0;
	return {
		...POSE,
		body: {
			up: (-0.28 + 0.03 * heave) * far,
			ahead: 0.12 * far,
			side: 0.16 * far,
			pitch: (0.12 - 0.02 * heave) * far,
			yaw: -0.08 * far,
			roll: -0.07 * far
		},
		arms: {
			L: armMix(EASY, LIMP, far),
			R: armMix(EASY, arm([-0.1, 0, 0.06], [-0.4 + 0.04 * heave, 0, 0]), far)
		},
		head: [(0.16 - 0.03 * heave) * far, 0.12 * far],
		eye: mix(0.85, 0.6, far) * (1 - fails * far)
	};
}

/** How it lies: over by this much, its chest, its kneecaps and its arms on the ground. */
const OVER = { pitch: 1.55, roll: 0.02, yaw: 0.05 } as const;

/** Hurt, and let fall by `fall` (1 is on the ground). */
function fallen(fall: number): RoyalPose {
	const from = hurtAt(ACTS.hurt, 1);
	return {
		...from,
		arms: {
			L: armMix(from.arms.L, LIES.L, fall),
			R: armMix(from.arms.R, LIES.R, fall)
		},
		legs: SPRAWL,
		head: [mix(from.head[0], 0.02, fall), mix(from.head[1], 0.2, fall)],
		eye: from.eye * (1 - clamp(fall * 1.4)),
		fallen: fall
	};
}

/** What moves one: its legs, and what of it could touch the ground. */
export interface RoyalRig {
	readonly legs: RoyalLegs;
	readonly touch: readonly { readonly node: TransformNode; readonly points: readonly Vector3[] }[];
	/** The front of each sole, and the node it hangs from. */
	readonly toes: readonly { readonly node: TransformNode; readonly point: Vector3 }[];
}
/** Ways to look for the corners that stick out furthest. */
const WAYS = Array.from({ length: 90 }, (_, n) => {
	const y = 1 - (2 * (n + 0.5)) / 90;
	const [r, a] = [Math.sqrt(1 - y * y), n * 2.399963];
	return new Vector3(r * Math.cos(a), y, r * Math.sin(a));
});
export function createRoyalRig(model: RoyalModel): RoyalRig {
	const nodes = new Map(model.root.getChildTransformNodes(false).map((n) => [n.name, n]));
	/** A point of the model as it stands, as a joint has it. */
	const own = (joint: RoyalJoint) => {
		const { at, turned } = model.stands(joint);
		const back = turned.conjugate();
		return (p: Vector3) => p.subtract(at).applyRotationQuaternionInPlace(back);
	};
	const furthest = (corners: readonly Vector3[], way: Vector3) =>
		corners.reduce((a, b) => (Vector3.Dot(b, way) > Vector3.Dot(a, way) ? b : a));
	const touch = ROYAL_JOINTS.map((joint) => {
		const corners = model.corners(joint, ['thrust']);
		const out = new Set(WAYS.map((way) => furthest(corners, way)));
		return { node: nodes.get(joint)!, points: [...out].map(own(joint)) };
	});
	const toes = (['L', 'R'] as const).map((side) => {
		const foot = `Foot.${side}` as const;
		const front = furthest(model.corners(foot), new Vector3(0, -0.3, 1));
		return { node: nodes.get(foot)!, point: own(foot)(front) };
	});
	return { legs: createRoyalLegs(model), touch, toes };
}

const SIDES = ['L', 'R'] as const;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
/** A limb's turn as its joint takes it; a right one is its left's in a mirror. */
function limb([back, roll, out]: Limb, side: Side): Quaternion {
	const q = Quaternion.RotationAxis(Z, out)
		.multiply(Quaternion.RotationAxis(X, back))
		.multiply(Quaternion.RotationAxis(Y, -roll));
	if (side === 'R') q.copyFromFloats(q.x, -q.y, -q.z, q.w);
	return q;
}
const LEG = ['Thigh', 'Shin', 'Foot'] as const;
/** Its legs let go of the ground by `k`, into `legs`. */
function loosen(model: RoyalModel, legs: RoyalPose['legs'], k: number): void {
	for (const side of SIDES) {
		const { thigh, shin, foot } = legs[side];
		const to = [limb(thigh, side), limb([shin, 0, 0], side), limb([foot, 0, 0], side)];
		LEG.forEach((n, i) => {
			const joint = `${n}.${side}` as const;
			model.set(joint, Quaternion.Slerp(model.joint(joint), to[i]!, k));
		});
	}
}

/** The furthest its body comes down to keep its feet on the ground, m. */
const DIP = 1.4;
/** `pose`'s body, let down just as far as both legs need to reach their feet. */
function within(legs: RoyalLegs, { body, feet }: RoyalPose): BodyMove {
	const at = (dip: number): BodyMove => ({ ...body, up: (body.up ?? 0) - dip });
	const reach = (dip: number) => SIDES.every((side) => legs.stand(side, at(dip), feet[side]));
	if (reach(0)) return body;
	let [short, far] = [0, DIP];
	for (let n = 0; n < 8; n++) {
		const dip = (short + far) / 2;
		if (reach(dip)) far = dip;
		else short = dip;
	}
	return at(far);
}
/** How far a pod's lids swing, radians. */
const OPEN = 1.75;

/** Puts `model` as `pose` has it. Its place on the ground (`ahead`, `turned`) is the caller's. */
export function strike(model: RoyalModel, pose: RoyalPose, rig: RoyalRig): void {
	const hold = ({ side = 0, up = 0, ahead = 0, pitch = 0, yaw = 0, roll = 0 }: BodyMove) => {
		model.shift(side, up, ahead);
		model.turn('Body', pitch, yaw, roll);
	};
	const body = pose.aloft < 1 ? within(rig.legs, pose) : pose.body;
	hold(body);
	if (pose.aloft < 1) for (const side of SIDES) rig.legs.stand(side, body, pose.feet[side]);
	else for (const side of SIDES) model.slide(`Foot.${side}`, Vector3.ZeroReadOnly);
	if (pose.aloft > 0) loosen(model, pose.legs, pose.aloft);
	model.turn('Head', ...pose.head);
	for (const side of SIDES) {
		const { arm: upper, fore, hand, fingers, index } = pose.arms[side];
		model.set(`Arm.${side}`, limb(upper, side));
		model.set(`Fore.${side}`, limb(fore, side));
		model.set(`Hand.${side}`, limb(hand, side));
		model.turn(`Fingers.${side}`, fingers);
		model.turn(`Index.${side}`, index);
		model.turn(`LidO.${side}`, OPEN * pose.pods);
		model.turn(`LidI.${side}`, OPEN * pose.pods);
	}
	model.glow('eye', pose.eye);
	for (const light of ['muzzle', 'rounds', 'thrust'] as const) model.glow(light, pose[light]);
	if (pose.fallen > 0) topple(model, pose, body, rig, hold);
}

/** Over on to its face about the front of its feet, which stay where they stood, its lowest part always on the ground. */
function topple(
	model: RoyalModel,
	{ fallen: fall, legs }: RoyalPose,
	stood: BodyMove,
	{ touch, toes }: RoyalRig,
	hold: (body: BodyMove) => void
): void {
	const settle = () => {
		for (const joint of touch) joint.node.computeWorldMatrix(true);
	};
	const spot = new Vector3();
	const up = model.root.getWorldMatrix().clone().invert();
	const from = ({ node, point }: { node: TransformNode; point: Vector3 }) =>
		Vector3.TransformCoordinatesToRef(
			Vector3.TransformCoordinatesToRef(point, node.getWorldMatrix(), spot),
			up,
			spot
		);
	const front = () => toes.reduce((sum, toe) => sum + from(toe).z, 0) / toes.length;
	settle();
	const stands = front();
	// Its legs go stiff first, so they are never dragged through the ground.
	loosen(model, legs, smooth(clamp(fall * 3)));
	const over: BodyMove = {
		side: stood.side ?? 0,
		pitch: mix(stood.pitch ?? 0, OVER.pitch, fall),
		yaw: mix(stood.yaw ?? 0, OVER.yaw, fall),
		roll: mix(stood.roll ?? 0, OVER.roll, fall)
	};
	hold(over);
	settle();
	const ahead = stands - front();
	let low = Infinity;
	for (const { node, points } of touch)
		for (const point of points) low = Math.min(low, from({ node, point }).y);
	hold({ ...over, ahead, up: -low });
}
