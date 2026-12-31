// How an Invid Soldier moves (#3255): each act a pose for a moment in it, worked out from
// nothing but how far through it is, so it looks the same every time. It is built like a
// man and polices streets, so it goes like police and not like an animal: upright, square,
// a footfall to every beat, its head and its one eye doing the looking. Its trouser legs
// reach the ground and do not bend at the ankle, so a leg tips up on its toe as a stiff
// boot does. An arm comes up level before it fires: that is all the warning there is.
//
// `poseAt` is for the show and knows of no fight; `liveAt` (#3424) is the same body doing what
// one's core record says. Every number is a guess (Taste.md), not yet seen by David.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import {
	add,
	cross,
	dot,
	multiply,
	rotateVector,
	scale,
	slerp,
	sub,
	type Quat,
	type Vec3
} from '../../core/math';
import { back, carry, turnAbout, type JointAt } from './cycloneRider';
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
import { NO_REGARD, type Regard } from './regard';
import { SOLDIER_JOINTS, type SoldierJoint, type SoldierModel } from './soldierModel';

/** core/math's, without `Math.hypot`, which takes far longer: a leg asks for hundreds a frame (#3414). */
const length = ({ x, y, z }: Vec3) => Math.sqrt(x * x + y * y + z * z);
const unit = (v: Vec3): Vec3 => scale(v, 1 / Math.max(length(v), 1e-9));

type Side = 'L' | 'R';
const SIDES = ['L', 'R'] as const;

/** An arm, radians from how it hangs in the file: forward, out from its side, and the elbow bent. */
export interface ArmPose {
	readonly swing: number;
	readonly out: number;
	readonly bend: number;
	/** Up, its gun level and straight ahead: 0 .. 1; and thrown back by a shot: 0 .. 1. */
	readonly aim: number;
	readonly kick: number;
	/** The forearm turned up from there, out to its side (radians): a hand put up. */
	readonly lift?: number;
	/** Level, how far to its left of straight ahead it points (radians). */
	readonly across?: number;
}
export interface SoldierPose {
	/** Where all of it has gone from where it began: m ahead of it, and radians to its left. */
	readonly ahead: number;
	readonly turned: number;
	readonly body: BodyMove;
	readonly feet: Readonly<Record<Side, FootPlace>>;
	readonly arms: Readonly<Record<Side, ArmPose>>;
	/** The light at the end of each arm: 0 or 1. */
	readonly flash: Readonly<Record<Side, number>>;
	/** Its head to its left and down, and its eye on from there (radians). */
	readonly head: readonly [left: number, down: number];
	readonly look: number;
	/** Its eye's light, 0 to 1. */
	readonly eye: number;
	/** How far it has fallen: 0 on its feet, 1 on its back. */
	readonly fallen: number;
}

/** Each act and how long it lasts (s), in the order the show plays them. */
export const ACTS = {
	stand: 6,
	notice: 2.4,
	point: 2.8,
	walk: 4.6,
	fire: 4.8,
	hit: 1.3,
	turn: 2.8,
	run: 2.3,
	back: 2.8,
	hurt: 4,
	down: 1.5,
	wreck: 3,
	rise: 2.6
} as const;
export type SoldierAct = keyof typeof ACTS;
export const SOLDIER_ACTS = Object.keys(ACTS) as SoldierAct[];

/** The way its left gun points in the file; tools/assets/blender/invid_soldier.py prints it. */
export const BARREL: Vec3 = unit({ x: -0.1305, y: -0.5523, z: 0.8234 });
/** When it fires (s): twice with its right arm, then twice with its left. */
export const SHOTS: Readonly<Record<Side, readonly number[]>> = { R: [1.15, 1.6], L: [3.15, 3.6] };
const LIT = 0.12;

/** How it stands, against the file's dead straight legs: down, and its feet out and forward (m). */
const STANCE = { down: 0.01, out: 0.02, fore: 0.07 } as const;
/** The front edge of its left foot from its ankle (m): what a leg tips up on. */
const TOE: Vec3 = { x: 0.02, y: -0.161, z: 0.275 };
/** The furthest it tips, how far of that to reach a foot left behind, and how far forward a shin leans over a flat foot (radians): past that its hem is in the ground. */
const TIP = 1.05;
const TRAIL = 0.5;
const LEAN = 0.1;
/** The furthest its body comes down for its feet to reach the ground (m). */
const DIP = 0.3;
/** How far short of straight a leg put out ahead stays (m): it comes down on a soft knee. */
const SOFT = 0.03;
/** A leg is never pulled straight: near that, a knee snaps. */
const TAUT = 0.9935;
/** How far a shot throws an arm back (m). */
const KICK = 0.035;

const X = { x: 1, y: 0, z: 0 };
const Y = { x: 0, y: 1, z: 0 };
const Z = { x: 0, y: 0, z: 1 };
const NONE: Quat = { x: 0, y: 0, z: 0, w: 1 };
const flip = (v: Vec3, side: Side): Vec3 => (side === 'L' ? v : { ...v, x: -v.x });
const babylon = ({ x, y, z, w }: Quat): Quaternion => new Quaternion(x, y, z, w);
const between = (a: Vec3, b: Vec3): Quat => {
	const c = cross(a, b);
	return length(c) < 1e-6 ? NONE : carry(a, unit(c), b, unit(c));
};

// ---- the acts ----
const EASY: ArmPose = { swing: 0.05, out: 0.09, bend: 0.2, aim: 0, kick: 0 };
const LIMP: ArmPose = { swing: -0.22, out: 0.24, bend: -0.25, aim: 0, kick: 0 };
/** Flat on its back, its arms fallen open. */
const FLUNG: ArmPose = { swing: -0.45, out: 0.55, bend: -0.5, aim: 0, kick: 0 };
/** Its arm straight up and out to its side, as high as it goes with no part of it in its body (#3424). */
const SIGNAL: ArmPose = { swing: 0.3, out: 1.1, bend: -0.5, aim: 0, kick: 0, lift: 0.75 };
const armMix = (a: ArmPose, b: ArmPose, k: number): ArmPose => ({
	swing: mix(a.swing, b.swing, k),
	out: mix(a.out, b.out, k),
	bend: mix(a.bend, b.bend, k),
	aim: mix(a.aim, b.aim, k),
	kick: mix(a.kick, b.kick, k),
	lift: mix(a.lift ?? 0, b.lift ?? 0, k),
	across: mix(a.across ?? 0, b.across ?? 0, k)
});

const POSE: SoldierPose = {
	ahead: 0,
	turned: 0,
	body: {},
	feet: { L: {}, R: {} },
	arms: { L: EASY, R: EASY },
	flash: { L: 0, R: 0 },
	head: [0, 0],
	look: 0,
	eye: 0.85,
	fallen: 0
};

/** How far it walks out and runs back (m). */
export const FAR = 3.6;
const PIVOT = { steps: 6, air: 0.8, high: 0.07 } as const;
const GAITS = {
	walk: {
		go: (k: number) => ({ ahead: FAR * pace(k, 0.22), turned: 0 }),
		steps: 9,
		air: 0.8,
		high: 0.08
	},
	turn: { go: (k: number) => ({ ahead: FAR, turned: Math.PI * pace(k, 0.12) }), ...PIVOT },
	run: {
		go: (k: number) => ({ ahead: FAR * (1 - pace(k, 0.32)), turned: Math.PI }),
		steps: 8,
		air: 0.95,
		high: 0.12
	},
	back: { go: (k: number) => ({ ahead: 0, turned: Math.PI * (1 + pace(k, 0.12)) }), ...PIVOT }
} satisfies Partial<Record<SoldierAct, Gait>>;
/** What each way of going does with the rest of it: arms swung, leant forward, up and down (m), side to side (m). */
const CARRIES = {
	walk: { arms: 0.13, lean: 0.015, bob: 0, sway: 0.02, sunk: 0, bend: 0 },
	run: { arms: 0.2, lean: 0.13, bob: 0.012, sway: 0.015, sunk: 0.025, bend: 0.4 },
	turn: { arms: 0, lean: 0, bob: 0, sway: 0.02, sunk: 0, bend: 0 },
	back: { arms: 0, lean: 0, bob: 0, sway: 0.02, sunk: 0, bend: 0 }
} as const;

function going(act: keyof typeof GAITS, k: number): SoldierPose {
	const gait: Gait = GAITS[act];
	const how = CARRIES[act];
	const { ahead, turned } = gait.go(k);
	const under = Math.min(step(k, 0, 0.13), 1 - step(k, 0.87, 1));
	// One beat a footfall, its left first.
	const beat = k * (gait.steps + 1);
	const sway = Math.sin((beat - 0.5) * Math.PI) * under;
	const bob = Math.cos((beat - 0.5) * 2 * Math.PI) * under;
	const arm = (side: 1 | -1): ArmPose => ({
		...EASY,
		// Its right arm goes with its left foot.
		swing: EASY.swing + side * how.arms * sway,
		out: EASY.out + (how.arms > 0 ? 0.09 * under : 0),
		bend: EASY.bend + how.bend * under
	});
	const pivots = act === 'turn' || act === 'back';
	return {
		...POSE,
		ahead,
		turned,
		body: {
			up: -how.sunk * under - how.bob * bob,
			side: -how.sway * sway,
			pitch: how.lean * under
		},
		feet: feetOf(gait, k),
		arms: { L: arm(1), R: arm(-1) },
		// It looks the way it is going before the rest of it comes round.
		head: [pivots ? 0.3 * held(k, 0, 0.92, 0.25) : 0, 0],
		look: pivots ? 0.4 * held(k, 0, 0.92, 0.25) : 0,
		eye: act === 'run' ? mix(0.85, 1, under) : 0.85
	};
}

/** Badly hurt: sunk to its left, that arm dead, its eye failing. `s`: seconds into it; `far`: how much of it. */
function hurtAt(s: number, far: number): SoldierPose {
	const heave = Math.sin((s / 2) * 2 * Math.PI) * far;
	const fails = Math.sin(s * 27) * Math.sin(s * 11) > 0.3 ? 0.65 : 0;
	return {
		...POSE,
		body: {
			up: (-0.075 + 0.01 * heave) * far,
			side: 0.05 * far,
			ahead: 0.03 * far,
			pitch: (0.2 - 0.02 * heave) * far,
			roll: -0.07 * far
		},
		arms: {
			L: armMix(EASY, LIMP, far),
			R: { ...EASY, swing: EASY.swing + 0.12 * far, bend: EASY.bend + 0.15 * far }
		},
		head: [0.08 * far, (0.14 + 0.05 * heave) * far],
		eye: mix(0.85, 0.6, far) * (1 - fails * far)
	};
}

/** Hurt, and let fall by `fall` (1 is flat on its back). */
function fallenAt(fall: number): SoldierPose {
	const from = hurtAt(ACTS.hurt, 1);
	return {
		...from,
		arms: { L: armMix(from.arms.L, FLUNG, fall), R: armMix(from.arms.R, FLUNG, fall) },
		head: [mix(from.head[0], 0.25, fall), mix(from.head[1], 0.05, fall)],
		eye: from.eye * (1 - clamp(fall * 1.3)),
		fallen: fall
	};
}

/** Its right arm put `up` with its fist alight, and brought `down` to point straight ahead, or `across` from there: 0 to 1 each. */
function pointing(up: number, down: number, from: SoldierPose = POSE, across = 0): SoldierPose {
	const raised = armMix(from.arms.R, SIGNAL, up);
	return {
		...from,
		body: { ...from.body, yaw: (from.body.yaw ?? 0) - 0.08 * up + 0.1 * down },
		arms: { ...from.arms, R: armMix(raised, { ...EASY, aim: 1, across }, down) },
		flash: { ...from.flash, R: up > 0.6 ? 1 : 0 },
		head: [from.head[0], from.head[1] - 0.06 * up],
		eye: mix(from.eye, 1, Math.max(up, down))
	};
}

/** One that walks and points for real (#3424), as its body is now: each 0 to 1 but `steps`. */
export interface Living {
	/** Footfalls so far, the left's the even ones; and how far it is into its walk. */
	readonly steps: number;
	readonly walk: number;
	/** Its right arm up, then down on somebody; its left up to fire, its light, and thrown back by it. */
	readonly up: number;
	readonly down: number;
	readonly aim: number;
	readonly lit: number;
	readonly kick: number;
	/** A blow it is still coming out of, and how far it has fallen. */
	readonly struck: number;
	readonly fallen: number;
	/** Its head down and a shoulder first, to get through a narrow place. */
	readonly duck?: number;
	/** What its eye and head are on, and how an order takes it (#4060). */
	readonly regard?: Regard;
}

/** How far its pointing arm goes out to its own side; to the other its chest goes round, the arm being in its way (radians). Past either its body has to turn. */
const ACROSS = { out: 0.6, over: 0.3 } as const;
/** Its chest goes this far round with the arm that points (radians), which the arm makes up for. */
const CHEST = 0.1;

/**
 * Through a doorway: all of it turned to its left, its right shoulder first (radians;
 * the caller turns it), let down and leant (m, radians), its head still the way it
 * goes, its arms out, its feet further apart (m), and its steps this much shorter, so they never cross.
 */
export const SIDLE = {
	turn: 1.4,
	down: 0.13,
	lean: 0.04,
	head: 0.8,
	out: 0.14,
	short: 0.6,
	wide: 0.06
} as const;
/** A walking foot is in the air for this much of a step, and goes this high (m). */
const TREAD = { air: 0.8, high: 0.09 } as const;

/** What its body does as it is in `m`, a footfall every `stride` (m): its feet stay where they come down. */
export function liveAt(m: Living, stride: number): SoldierPose {
	if (m.fallen > 0) return fallenAt(m.fallen);
	const { walk, duck = 0, regard: g = NO_REGARD } = m;
	const far = ((2 - TREAD.air) / 2) * stride;
	const turn = SIDLE.turn * duck;
	const foot = (late: 0 | 1): FootPlace => {
		const { z = 0, ...rest } = ahead(late);
		const by = z * (1 - SIDLE.short * duck);
		return duck
			? {
					...rest,
					z: by * Math.cos(turn),
					x: -by * Math.sin(turn) + (late ? -1 : 1) * SIDLE.wide * duck
				}
			: { ...rest, z };
	};
	const ahead = (late: 0 | 1): FootPlace => {
		// Down on the whole number, and up `air` before the next one of its own.
		const u = (((m.steps + late + TREAD.air) % 2) + 2) % 2;
		if (u >= TREAD.air) return { z: walk * mix(far, -far, (u - TREAD.air) / (2 - TREAD.air)) };
		const over = u / TREAD.air;
		return {
			z: walk * mix(-far, far, smooth(over)),
			up: walk * TREAD.high * Math.sin(Math.PI * over),
			hang: walk * 0.22 * Math.sin(Math.PI * over) ** 2
		};
	};
	const sway = Math.sin((m.steps - 0.5) * Math.PI) * walk;
	const arm = (side: 1 | -1): ArmPose => ({
		...EASY,
		swing: EASY.swing + side * 0.2 * sway,
		out: EASY.out + 0.09 * walk + SIDLE.out * duck + 0.16 * g.start,
		// Called, its arms go straight down its sides; startled, they come up.
		bend: EASY.bend - 0.1 * g.heed + 0.3 * g.start
	});
	const left = armMix(arm(1), { ...EASY, aim: 1, kick: m.kick }, m.aim);
	const aside = g.arm === null ? 0 : g.arm - CHEST;
	const across = Math.max(-ACROSS.out, Math.min(0, aside));
	const round = Math.max(0, Math.min(ACROSS.over, aside)) * m.down;
	const from: SoldierPose = {
		...POSE,
		body: {
			side: -0.02 * sway,
			up: -0.03 * m.struck - SIDLE.down * duck - 0.03 * g.lost - 0.02 * g.start,
			ahead: -0.05 * m.struck - 0.04 * g.start,
			pitch:
				0.015 * walk -
				0.15 * m.struck +
				SIDLE.lean * duck +
				0.08 * g.lost -
				0.09 * g.start -
				0.03 * g.heed,
			yaw: 0.16 * m.struck - 0.08 * m.aim + round
		},
		feet: { L: foot(0), R: foot(1) },
		arms: { L: left, R: arm(-1) },
		flash: { L: m.lit, R: 0 },
		// It goes on looking where it goes.
		head: [-SIDLE.head * duck + g.head, 0.14 * g.lost],
		look: g.eye - g.head,
		eye: mix(0.85, 1, m.aim) - 0.5 * m.struck - 0.35 * g.lost
	};
	return pointing(m.up, m.down, from, across);
}

/** `act`, `k` (0 to 1) of the way through; every one starts as the last one ends. */
export function poseAt(act: SoldierAct, k: number): SoldierPose {
	const s = k * ACTS[act];
	switch (act) {
		case 'stand': {
			// Dead still but for its eye, which goes from side to side, its head a little after it.
			const ends = held(k, 0, 1, 0.12);
			const sweep = (late: number) => Math.sin((2 * k - late) * 2 * Math.PI) * ends;
			return {
				...POSE,
				body: { up: 0.003 * Math.sin((s / 3) * 2 * Math.PI) * ends },
				look: 0.7 * sweep(0),
				head: [0.22 * sweep(0.07), 0]
			};
		}
		case 'notice': {
			// Its eye goes there at once, then its head, then its shoulders square up to it.
			const eye = held(k, 0.05, 0.98, 0.09);
			const head = held(k, 0.12, 0.98, 0.12);
			const chest = held(k, 0.24, 0.98, 0.16);
			return {
				...POSE,
				body: { yaw: 0.22 * chest, up: -0.012 * chest },
				look: 0.75 * eye - 0.45 * chest,
				head: [0.36 * head - 0.08 * chest, 0],
				arms: {
					L: { ...EASY, bend: EASY.bend + 0.12 * chest },
					R: { ...EASY, bend: EASY.bend + 0.2 * chest, swing: EASY.swing + 0.1 * chest }
				},
				eye: mix(0.85, 1, eye)
			};
		}
		case 'point': {
			// Up, and held with a light at the fist; then down, straight at whoever it is for.
			const up = step(s, 0.1, 0.45) * (1 - step(s, 1.2, 1.5));
			return pointing(up, step(s, 1.2, 1.5) * (1 - step(s, 1.9, 2.6)));
		}
		case 'walk':
		case 'turn':
		case 'run':
		case 'back':
			return going(act, k);
		case 'fire': {
			const thrown = (at: number) => (s < at ? 0 : Math.max(0, 1 - (s - at) / 0.38) ** 2);
			const kick = (side: Side) => Math.max(...SHOTS[side].map(thrown));
			const lit = (side: Side) => (SHOTS[side].some((at) => s >= at && s <= at + LIT) ? 1 : 0);
			// Up in half a second, held level for as long again before the first shot.
			const aim: Record<Side, number> = {
				R: held(s, 0.1, 2.6, 0.55),
				L: held(s, 2.1, 4.7, 0.55)
			};
			const up = Math.max(aim.L, aim.R);
			const kicked = kick('L') - kick('R');
			return {
				...POSE,
				ahead: FAR,
				body: {
					up: -0.015 * up,
					// Its shoulder behind the arm that is up.
					yaw: 0.08 * (aim.R - aim.L) + 0.03 * kicked,
					pitch: -0.012 * Math.abs(kicked)
				},
				arms: {
					L: { ...EASY, aim: aim.L, kick: kick('L') },
					R: { ...EASY, aim: aim.R, kick: kick('R') }
				},
				flash: { L: lit('L'), R: lit('R') },
				eye: mix(0.85, 1, up)
			};
		}
		case 'hit': {
			// Back in a twentieth of a second, and slowly up again.
			const struck = step(k, 0, 0.07) * (1 - step(k, 0.09, 1));
			return {
				...POSE,
				ahead: FAR,
				body: {
					ahead: -0.05 * struck,
					up: -0.03 * struck,
					pitch: -0.15 * struck,
					yaw: 0.16 * struck,
					roll: 0.04 * struck
				},
				arms: {
					L: { ...EASY, out: EASY.out + 0.22 * struck, swing: EASY.swing - 0.1 * struck },
					R: { ...EASY, out: EASY.out + 0.15 * struck, swing: EASY.swing + 0.2 * struck }
				},
				head: [-0.2 * struck, -0.03 * struck],
				eye: 0.85 - 0.5 * struck
			};
		}
		case 'hurt':
			return hurtAt(s, step(k, 0, 0.18));
		case 'down':
			// It hangs a moment, then goes over backwards, stiff as a post.
			return fallenAt(clamp((k - 0.1) / 0.78) ** 2.4);
		case 'wreck':
			return fallenAt(1);
		case 'rise':
			return k < 0.75 ? fallenAt(1 - smooth(k / 0.75)) : hurtAt(ACTS.hurt, 1 - step(k, 0.75, 1));
	}
}

// ---- its limbs ----
interface Lie {
	readonly own: Vec3;
	readonly across: Vec3;
}
const lieOf = (bone: Vec3): Lie => {
	const own = unit(bone);
	return { own, across: unit(sub(X, scale(own, dot(X, own)))) };
};
interface Leg {
	readonly hip: Vec3;
	readonly thigh: Vec3;
	readonly shin: Vec3;
	/** Which way each of those lies, and square across it. */
	readonly thighLies: Lie;
	readonly shinLies: Lie;
	/** Where its ankle stands, in the model's frame. */
	readonly ankle: Vec3;
}
export interface SoldierRig {
	readonly legs: Readonly<Record<Side, Leg>>;
	/** What of it could touch the ground, as each joint has it. */
	readonly touch: readonly { readonly node: TransformNode; readonly points: readonly Vector3[] }[];
	/** The back edge of each foot. */
	readonly heels: readonly { readonly node: TransformNode; readonly point: Vector3 }[];
}

/** What `strike` needs of a model, read off it as it stands in its file. `like`: another body's of the same file, whose measures this one shares: looking for the corners again takes most of a frame (#4134). */
export function createSoldierRig(model: SoldierModel, like?: SoldierRig): SoldierRig {
	const at = (j: SoldierJoint): Vec3 => {
		const { x, y, z } = model.stands(j).at;
		return { x, y, z };
	};
	const leg = (side: Side): Leg => {
		const [hip, knee, ankle] = [at(`Thigh.${side}`), at(`Shin.${side}`), at(`Foot.${side}`)];
		const [thigh, shin] = [sub(knee, hip), sub(ankle, knee)];
		return {
			hip: sub(hip, at('Body')),
			thigh,
			shin,
			thighLies: lieOf(thigh),
			shinLies: lieOf(shin),
			ankle: add(ankle, flip({ x: STANCE.out, y: 0, z: STANCE.fore }, side))
		};
	};
	const nodes = new Map<string, TransformNode>(
		model.root.getChildTransformNodes(false).map((n) => [n.name, n])
	);
	if (like)
		return {
			legs: like.legs,
			touch: like.touch.map(({ node, points }) => ({ node: nodes.get(node.name)!, points })),
			heels: like.heels.map(({ node, point }) => ({ node: nodes.get(node.name)!, point }))
		};
	/** The corners of a joint that stick out furthest, as it has them. */
	const ends = (joint: SoldierJoint) => {
		const corners = model.corners(joint);
		const from = model.stands(joint).at;
		const out = new Set(
			WAYS.map((way) =>
				corners.reduce((a, b) => (Vector3.Dot(b, way) > Vector3.Dot(a, way) ? b : a))
			)
		);
		return [...out].map((p) => p.subtract(from));
	};
	return {
		legs: { L: leg('L'), R: leg('R') },
		touch: SOLDIER_JOINTS.map((j) => ({ node: nodes.get(j)!, points: ends(j) })),
		heels: SIDES.map((side) => {
			const joint = `Foot.${side}` as const;
			const point = ends(joint).reduce((a, b) => (b.z - b.y * 0.01 < a.z - a.y * 0.01 ? b : a));
			return { node: nodes.get(joint)!, point };
		})
	};
}
/** Ways to look for the corners that stick out furthest. */
const WAYS = Array.from({ length: 90 }, (_, n) => {
	const y = 1 - (2 * (n + 0.5)) / 90;
	const [r, a] = [Math.sqrt(1 - y * y), n * 2.399963];
	return new Vector3(r * Math.cos(a), y, r * Math.sin(a));
});

/** How far a leg must tip to stand (`stood`), from a body held `body` to an ankle held `foot`. Asked many times a frame (#3414): it works out no more than the answer needs. */
function reach(side: Side, leg: Leg, body: JointAt, foot: JointAt) {
	const from = add(body.at, rotateVector(body.turn, leg.hip));
	const [la, lb] = [length(leg.thigh), length(leg.shin)];
	const most = (la + lb) * TAUT;
	const toe = rotateVector(foot.turn, flip(TOE, side));
	const edge = rotateVector(foot.turn, X);
	// The knee goes the way the body faces, and a little out over the foot.
	const front = rotateVector(body.turn, flip({ x: 0.2, y: 0, z: 1 }, side));
	const right = rotateVector(body.turn, X);
	/** Its ankle, tipped `by`, and the line to it from the hip. */
	const tipped = (by: number) => {
		const turn = turnAbout(edge, by);
		const at = add(foot.at, sub(toe, rotateVector(turn, toe)));
		const line = sub(at, from);
		return { turn, at, line, long: length(line) };
	};
	// How long that line is goes as the angle's cosine and sine: all most tries need.
	const spun = scale(edge, dot(edge, toe));
	const [arm, still] = [sub(toe, spun), sub(sub(add(foot.at, toe), from), spun)];
	const [c, s] = [dot(still, arm), dot(still, cross(edge, toe))];
	const nearest = (dot(still, still) + dot(arm, arm) - most * most) / 2;
	const touches = (by: number) => c * Math.cos(by) + s * Math.sin(by) >= nearest;
	type Tipped = ReturnType<typeof tipped>;
	/** Its knee, and the pin through it, square to the leg's plane, which stays the pin. */
	const bent = ({ line, long }: Tipped) => {
		const span = Math.min(long, most);
		const way = unit(line);
		const pole = unit(sub(front, scale(way, dot(front, way))));
		const along = (la * la - lb * lb + span * span) / (2 * span);
		const knee = add(
			scale(way, along),
			scale(pole, Math.sqrt(Math.max(0, la * la - along * along)))
		);
		const pin = unit(cross(way, pole));
		return {
			knee,
			below: sub(scale(way, span), knee),
			pinned: scale(pin, Math.sign(dot(pin, right)) || 1)
		};
	};
	const turned = ({ own, across }: Lie, now: Vec3, pinned: Vec3): Quat => {
		const to = unit(now);
		return carry(own, across, to, unit(sub(pinned, scale(to, dot(pinned, to)))));
	};
	/** Whether its shin leans too far forward over its foot. */
	const leans = (t: Tipped) => {
		const { below, pinned } = bent(t);
		const lower = turned(leg.shinLies, below, pinned);
		const up = rotateVector(multiply(back(multiply(t.turn, foot.turn)), lower), Y);
		return Math.atan2(up.z, up.y) > LEAN;
	};
	/** The least tip between two that will do, or the most if none does. */
	const least = (from_: number, to: number, will: (by: number) => boolean) => {
		if (will(from_)) return from_;
		let [low, high] = [from_, to];
		for (let n = 0; n < 14; n++) {
			const mid = (low + high) / 2;
			if (will(mid)) high = mid;
			else low = mid;
		}
		return high;
	};
	// Flat if it can be. One left behind tips up on its toe until the leg reaches; and any
	// tips until its shin's hem clears the ground.
	const behind = dot(sub(from, foot.at), rotateVector(body.turn, Z));
	const trails = TRAIL * smooth(behind / 0.2);
	const reaches = least(0, trails, touches);
	const stood = tipped(least(reaches, TIP, (by) => !leans(tipped(by))));
	return {
		/** How much more the body must come down for its knee to be soft (m). */
		stiff: stood.long - most + SOFT * smooth(-behind / 0.3),
		/** Each joint's turn in the one over it, and how far short it falls (m). */
		joints() {
			const { knee, below, pinned } = bent(stood);
			const upper = turned(leg.thighLies, knee, pinned);
			const lower = turned(leg.shinLies, below, pinned);
			return {
				upper: multiply(back(body.turn), upper),
				lower: multiply(back(upper), lower),
				foot: multiply(back(lower), multiply(stood.turn, foot.turn)),
				short: Math.max(0, stood.long - most)
			};
		}
	};
}

/** Where a foot put at `place` has its ankle. */
const footAt = (side: Side, { legs }: SoldierRig, place: FootPlace): JointAt => {
	const facing = turnAbout(Y, place.yaw ?? 0);
	return {
		at: add(rotateVector(facing, legs[side].ankle), {
			x: place.x ?? 0,
			y: place.up ?? 0,
			z: place.z ?? 0
		}),
		turn: multiply(facing, turnAbout(X, place.hang ?? 0))
	};
};
const bodyOf = (origin: Vec3, move: BodyMove): JointAt => {
	const { x, y, z } = origin;
	const { side = 0, up = 0, ahead = 0, pitch = 0, yaw = 0, roll = 0 } = move;
	const turn = Quaternion.RotationYawPitchRoll(yaw, pitch, roll);
	return {
		at: { x: x + side, y: y + up - STANCE.down, z: z + ahead },
		turn: { x: turn.x, y: turn.y, z: turn.z, w: turn.w }
	};
};
/** `pose`'s body, let down just as far as both legs need to reach their feet: over each planted foot it rises, between two it sinks. */
function within(origin: Vec3, { body, feet }: SoldierPose, rig: SoldierRig): BodyMove {
	const at = (dip: number): BodyMove => ({ ...body, up: (body.up ?? 0) - dip });
	const stood = { L: footAt('L', rig, feet.L), R: footAt('R', rig, feet.R) };
	const both = (dip: number) => {
		const now = bodyOf(origin, at(dip));
		return SIDES.every((side) => reach(side, rig.legs[side], now, stood[side]).stiff <= 1e-6);
	};
	if (both(0)) return body;
	let [short, far] = [0, DIP];
	for (let n = 0; n < 12; n++) {
		const dip = (short + far) / 2;
		if (both(dip)) far = dip;
		else short = dip;
	}
	return at(far);
}

/** With its gun level: the upper arm forward and out, and the forearm on from it. */
const AIMED = { swing: 0.75, out: 0.12 } as const;
const upperArm = (side: Side, swing: number, out: number) =>
	multiply(turnAbout(Z, side === 'L' ? out : -out), turnAbout(X, -swing));

/** Puts `model` as `pose` has it, its place on the ground (`ahead`, `turned`) the caller's; says how far short a foot fell of its mark (m), which should be nothing. */
export function strike(model: SoldierModel, asked: SoldierPose, rig: SoldierRig): number {
	const origin = model.stands('Body').at;
	const pose = { ...asked, body: within(origin, asked, rig) };
	const hold = ({ side = 0, up = 0, ahead = 0, pitch = 0, yaw = 0, roll = 0 }: BodyMove) => {
		model.shift(side, up - STANCE.down, ahead);
		model.turn('Body', pitch, yaw, roll);
	};
	hold(pose.body);
	const body = bodyOf(origin, pose.body);
	model.set('Head', babylon(multiply(turnAbout(Y, pose.head[0]), turnAbout(X, pose.head[1]))));
	model.set('Eye', babylon(turnAbout(Y, pose.look)));
	model.glow('eye', pose.eye);
	let short = 0;
	for (const side of SIDES) {
		const { swing, out, bend, aim, kick, lift = 0, across = 0 } = pose.arms[side];
		const barrel = flip(BARREL, side);
		const straight = slerp(upperArm(side, swing, out), upperArm(side, AIMED.swing, AIMED.out), aim);
		const upper = across ? multiply(turnAbout(Y, across * aim), straight) : straight;
		const level = multiply(back(upperArm(side, AIMED.swing, AIMED.out)), between(barrel, Z));
		const raised = multiply(turnAbout(Z, side === 'L' ? lift : -lift), turnAbout(X, -bend));
		const fore = slerp(raised, level, aim);
		model.set(`Arm.${side}`, babylon(upper));
		model.set(`Fore.${side}`, babylon(fore));
		const thrown = rotateVector(fore, scale(barrel, -KICK * kick));
		model.slide(`Fore.${side}`, new Vector3(thrown.x, thrown.y, thrown.z));
		model.glow(`flash${side}`, pose.flash[side]);

		const foot = reach(side, rig.legs[side], body, footAt(side, rig, pose.feet[side])).joints();
		short = Math.max(short, foot.short);
		model.set(`Thigh.${side}`, babylon(foot.upper));
		model.set(`Shin.${side}`, babylon(foot.lower));
		model.set(`Foot.${side}`, babylon(foot.foot));
	}
	if (pose.fallen > 0) topple(model, pose.fallen, pose.body, rig, hold);
	return short;
}

/** Flat on its back it lies on its pack and its heels, so its head end is a little up. */
const LIES: BodyMove = { pitch: -1.5, roll: 0.05 };
const LEG = ['Thigh', 'Shin', 'Foot'] as const;
/** Over backwards about its heels, which stay where they stood, its lowest part always on the ground. */
function topple(
	model: SoldierModel,
	fall: number,
	stood: BodyMove,
	{ touch, heels }: SoldierRig,
	hold: (body: BodyMove) => void
): void {
	const settle = () => {
		for (const { node } of touch) node.computeWorldMatrix(true);
	};
	const spot = new Vector3();
	const up = model.root.getWorldMatrix().clone().invert();
	const from = (node: TransformNode, point: Vector3) =>
		Vector3.TransformCoordinatesToRef(
			Vector3.TransformCoordinatesToRef(point, node.getWorldMatrix(), spot),
			up,
			spot
		);
	const back_ = () => heels.reduce((sum, h) => sum + from(h.node, h.point).z, 0) / heels.length;
	settle();
	const stands = back_();
	// Its legs go stiff first, a little apart.
	const stiff = smooth(clamp(fall * 3));
	for (const side of SIDES)
		for (const n of LEG) {
			const joint = `${n}.${side}` as const;
			const splay = n === 'Thigh' ? babylon(turnAbout(Z, side === 'L' ? 0.07 : -0.03)) : null;
			model.set(joint, Quaternion.Slerp(model.joint(joint), splay ?? Quaternion.Identity(), stiff));
		}
	const over: BodyMove = {
		side: stood.side ?? 0,
		pitch: mix(stood.pitch ?? 0, LIES.pitch!, fall),
		roll: mix(stood.roll ?? 0, LIES.roll!, fall)
	};
	hold(over);
	settle();
	const ahead = stands - back_();
	let low = Infinity;
	for (const { node, points } of touch)
		for (const point of points) low = Math.min(low, from(node, point).y);
	hold({ ...over, ahead, up: -low });
}
