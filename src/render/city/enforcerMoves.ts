// How an Invid Enforcer moves (#3247): each act a pose for a moment in it, worked out from
// nothing but how far through it is, so it looks the same every time. The heaviest and
// slowest of the Invid: it rolls from foot to foot, and its big guns take two seconds to
// charge, their mouths lighting one round at a time, which is all the warning there is.
// Nothing here knows of a fight. Every number is a guess (taste: pacing, silhouettes),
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
import { createEnforcerLegs, type EnforcerLegs } from './enforcerLegs';
import { ENFORCER_JOINTS, PORTS, type EnforcerJoint, type EnforcerModel } from './enforcerModel';

type Side = 'L' | 'R';
type Turn = readonly [x: number, y: number, z: number];
/** An arm, radians from how it stands; the other is its mirror. */
export interface ArmPose {
	/** The upper arm in its square seat: it only gives a little. */
	readonly arm: Turn;
	/** The forearm at the elbow's ball: down (above 0) or up, out to its side (above 0) or in, rolled. */
	readonly fore: Turn;
	/** Its three claws: spread below 0. */
	readonly claws: number;
}
/** A big gun, radians from how it stands: down above 0, and out to its own side above 0. */
type Aim = readonly [down: number, out: number];
export interface EnforcerPose {
	/** Where the whole machine has gone from where it began: m ahead of it, and radians to its left. */
	readonly ahead: number;
	readonly turned: number;
	readonly body: BodyMove;
	readonly feet: Readonly<Record<Side, FootPlace>>;
	readonly arms: Readonly<Record<Side, ArmPose>>;
	readonly guns: Readonly<Record<Side, Aim>>;
	/** The eye, turned to its left, and its light, the chin guns' and the big guns' three (0 to 1). */
	readonly look: number;
	readonly eye: number;
	readonly chin: number;
	readonly ports: readonly [number, number, number];
	/** How far it has fallen: 0 on its feet, 1 on its face. */
	readonly fallen: number;
}

/** Each act and how long it lasts (s), in the order the show plays them. */
export const ACTS = {
	stand: 6,
	walk: 10.5,
	turn: 8,
	home: 10.5,
	back: 8,
	chin: 2.2,
	fire: 5.6,
	swat: 3,
	hit: 1.6,
	hurt: 4.5,
	down: 2.6,
	wreck: 4,
	rise: 4
} as const;
export type EnforcerAct = keyof typeof ACTS;
export const ENFORCER_ACTS = Object.keys(ACTS) as EnforcerAct[];

const TURN = 2 * Math.PI;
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
/** The arm that swats: out wide with its claws open, then across in front of it. */
const WIDE: ArmPose = { arm: [0, 0.05, 0.05], fore: [-0.05, 1, 0], claws: -0.8 };
const ACROSS: ArmPose = { arm: [0, -0.05, 0], fore: [-0.12, -0.32, 0], claws: -0.25 };
/** Held back out of the way. */
const BACK: ArmPose = { arm: [0, 0, 0.04], fore: [0.15, 0.25, 0], claws: 0 };
const LIMP: ArmPose = { arm: [0, 0, 0.05], fore: [0.5, 0.12, 0], claws: -0.3 };
/** What the big guns do to point at one place, `AIM.at` m ahead of its hips and about a person's height up. */
export const AIM = { at: 14, high: 1.2, down: 0.27, out: -0.018 } as const;

const STILL: Readonly<Record<Side, FootPlace>> = { L: {}, R: {} };
const LEVEL: Readonly<Record<Side, Aim>> = { L: [0, 0], R: [0, 0] };
const POSE: EnforcerPose = {
	ahead: 0,
	turned: 0,
	body: {},
	feet: STILL,
	arms: { L: EASY, R: EASY },
	guns: LEVEL,
	look: 0,
	eye: 0.85,
	chin: 0.3,
	ports: [0, 0, 0],
	fallen: 0
};

/** How far it walks out and back, m. */
export const FAR = 7;
const WALK = { steps: 11, air: 0.72, high: 0.5 } as const;
const PIVOT = { steps: 11, air: 0.72, high: 0.42 } as const;
const GAITS = {
	walk: { go: (k: number) => ({ ahead: FAR * pace(k, 0.2), turned: 0 }), ...WALK },
	turn: { go: (k: number) => ({ ahead: FAR, turned: Math.PI * pace(k, 0.12) }), ...PIVOT },
	home: { go: (k: number) => ({ ahead: FAR * (1 - pace(k, 0.2)), turned: Math.PI }), ...WALK },
	back: { go: (k: number) => ({ ahead: 0, turned: Math.PI * (1 + pace(k, 0.12)) }), ...PIVOT }
} satisfies Partial<Record<EnforcerAct, Gait>>;

function going(act: keyof typeof GAITS, k: number): EnforcerPose {
	const gait: Gait = GAITS[act];
	const { ahead, turned } = gait.go(k);
	const under = Math.min(step(k, 0, 0.12), 1 - step(k, 0.88, 1));
	// One beat a footfall: over a planted foot at each whole one.
	const beat = k * (gait.steps + 1);
	const sway = Math.sin((beat - 0.5) * Math.PI) * under;
	const bob = Math.cos(beat * TURN) * under;
	const walks = act === 'walk' || act === 'home' ? 1 : 0.4;
	const arm = (side: 1 | -1): ArmPose => ({
		arm: [0, 0, 0],
		fore: [0.06 * under + 0.1 * side * sway * walks, 0.1 * under, 0],
		claws: -0.1 * under
	});
	return {
		...POSE,
		ahead,
		turned,
		body: {
			// It rolls: its weight goes right over the foot that has it, and settles there.
			up: -0.09 * under + 0.05 * bob,
			ahead: 0.1 * under,
			side: (walks < 1 ? 0.18 : 0.36) * sway,
			pitch: 0.03 * under - 0.012 * bob,
			yaw: -0.05 * sway * walks,
			// Not as it turns, or a hip meets the leg turned under it.
			roll: walks < 1 ? 0 : 0.055 * sway
		},
		feet: feetOf(gait, k),
		arms: { L: arm(1), R: arm(-1) },
		// Left behind a little as it lurches.
		guns: {
			L: [0.03 * bob - 0.03 * sway, 0.02 * sway],
			R: [0.03 * bob + 0.03 * sway, -0.02 * sway]
		},
		look: walks < 1 ? 0.4 * under : 0
	};
}

/** `act`, `k` (0 to 1) of the way through; every one starts as the last one ends. */
export function poseAt(act: EnforcerAct, k: number): EnforcerPose {
	const s = k * ACTS[act];
	switch (act) {
		case 'stand': {
			const ends = Math.min(step(k, 0, 0.12), 1 - step(k, 0.88, 1));
			const breath = Math.sin((s / 3) * TURN) * ends;
			// Each gun looks about on its own.
			const hunt = (late: number): Aim => [
				(0.09 + 0.09 * Math.sin((k * 2 + late) * TURN)) * ends,
				0.08 * Math.sin((k + late) * TURN) * ends
			];
			const arm: ArmPose = {
				arm: [0, 0, 0],
				fore: [0.04 * breath, 0, 0],
				claws: -0.08 + 0.08 * Math.cos((s / 3) * TURN)
			};
			return {
				...POSE,
				body: { up: 0.04 * breath - 0.05 * ends, pitch: -0.012 * breath },
				arms: { L: arm, R: arm },
				guns: { L: hunt(0.1), R: hunt(0.45) },
				look: 0.55 * Math.sin(k * TURN) * ends
			};
		}
		case 'walk':
		case 'turn':
		case 'home':
		case 'back':
			return going(act, k);
		case 'chin': {
			// Its head brought down on whatever is close, and a quick, small flicker.
			const aim = held(k, 0, 1, 0.2);
			const firing = step(k, 0.24, 0.28) * (1 - step(k, 0.76, 0.8));
			const flicker = Math.sin(s * 2 * TURN * 6) > 0 ? 1 : 0.15;
			return {
				...POSE,
				body: { up: -0.12 * aim, pitch: 0.09 * aim + 0.004 * flicker * firing },
				eye: mix(0.85, 1, aim),
				chin: mix(0.3, flicker, firing)
			};
		}
		case 'fire': {
			// Both down on one place, then the three rounds in each light in turn, then all of it at once.
			const aim = step(k, 0, 0.2) * (1 - step(k, 0.78, 1));
			const fired = 0.6;
			const kick = k < fired ? 0 : Math.exp(-(k - fired) * 16) * Math.min(1, (k - fired) / 0.012);
			const flash = k < fired ? 0 : 1 - step(k, fired + 0.02, fired + 0.1);
			const port = (n: number) =>
				k < fired
					? step(k, 0.22 + 0.11 * n, 0.28 + 0.11 * n) * mix(0.85, 1, step(k, 0.52, fired))
					: flash;
			const gun: Aim = [AIM.down * aim - 0.28 * kick, AIM.out * aim];
			const brace = armMix(EASY, BACK, aim);
			return {
				...POSE,
				body: {
					up: -0.18 * aim - 0.06 * kick,
					ahead: 0.2 * aim - 0.4 * kick,
					pitch: 0.02 * aim - 0.1 * kick
				},
				arms: { L: brace, R: brace },
				guns: { L: gun, R: gun },
				eye: 1,
				ports: [port(0), port(1), port(2)]
			};
		}
		case 'swat': {
			const out = step(k, 0.04, 0.38) * (1 - step(k, 0.48, 0.6));
			const over = step(k, 0.48, 0.6) * (1 - step(k, 0.7, 1));
			return {
				...POSE,
				body: {
					up: -0.08 * out - 0.2 * over,
					side: -0.15 * out + 0.1 * over,
					pitch: 0.05 * over,
					yaw: 0.14 * out - 0.12 * over,
					roll: 0.02 * out
				},
				arms: {
					L: armMix(armMix(EASY, WIDE, out), ACROSS, over),
					R: armMix(EASY, BACK, Math.max(out, over))
				},
				look: 0.35 * out - 0.2 * over,
				eye: mix(0.85, 1, Math.max(out, over))
			};
		}
		case 'hit': {
			const struck = k < 0.07 ? k / 0.07 : Math.exp(-(k - 0.07) * 5) * (1 - step(k, 0.7, 1));
			const arm: ArmPose = { arm: [0, 0, 0.05], fore: [0.12, 0.35, 0], claws: -0.5 };
			return {
				...POSE,
				body: {
					up: -0.06 * struck,
					ahead: -0.28 * struck,
					pitch: -0.09 * struck,
					yaw: 0.07 * struck,
					roll: 0.04 * struck
				},
				arms: { L: armMix(EASY, arm, struck), R: armMix(EASY, arm, struck * 0.6) },
				guns: { L: [-0.16 * struck, 0], R: [-0.08 * struck, 0] },
				look: -0.3 * struck,
				eye: 0.85 - 0.5 * struck
			};
		}
		case 'hurt':
			return hurtAt(s, step(k, 0, 0.2));
		case 'down':
			// It hangs a moment, then goes over like a tower.
			return fallen(clamp((k - 0.08) / 0.8) ** 2.6);
		case 'wreck':
			return fallen(1);
		case 'rise':
			return k < 0.75 ? fallen(1 - smooth(k / 0.75)) : hurtAt(ACTS.hurt, 1 - step(k, 0.75, 1));
	}
}

/** Badly hurt: sunk to its left, that arm dead and that gun hung, its eye failing. `far`: how far into it. */
function hurtAt(s: number, far: number): EnforcerPose {
	const heave = Math.sin((s / 2.25) * TURN) * far;
	const fails = Math.sin(s * 27) * Math.sin(s * 11) > 0.3 ? 0.6 : 0;
	return {
		...POSE,
		body: {
			up: (-0.4 + 0.05 * heave) * far,
			ahead: 0.25 * far,
			side: 0.2 * far,
			pitch: (0.1 - 0.015 * heave) * far,
			roll: -0.07 * far
		},
		arms: { L: armMix(EASY, LIMP, far), R: armMix(EASY, BACK, far * 0.6) },
		guns: { L: [0.36 * far, 0.05 * far], R: [(0.06 + 0.03 * heave) * far, 0] },
		look: 0.15 * heave,
		eye: mix(0.85, 0.6, far) * (1 - fails * far),
		chin: 0.3 * (1 - far)
	};
}

/** How it lies on its face: over by `pitch`, its legs trailing and its arms flung out under it. */
const LIES: {
	readonly body: { readonly pitch: number; readonly roll: number };
	readonly arms: Readonly<Record<Side, ArmPose>>;
	readonly guns: Readonly<Record<Side, Aim>>;
	readonly legs: Readonly<Record<Side, { readonly thigh: Turn; readonly shin: number }>>;
} = {
	body: { pitch: 1.5, roll: 0.03 },
	arms: {
		L: { arm: [0, 0, 0.05], fore: [-0.05, 0.35, 0], claws: -0.5 },
		R: { arm: [0, 0, 0.05], fore: [0, 0.2, 0], claws: -0.4 }
	},
	guns: { L: [0.1, 0.1], R: [-0.05, 0.05] },
	/** Each leg, radians from how it stands: the thigh, then the knee. */
	legs: { L: { thigh: [0.06, 0, 0.06], shin: 0.1 }, R: { thigh: [-0.03, 0, 0.03], shin: 0.04 } }
};

/** Hurt, and let fall by `fall` (1 is on the ground). */
function fallen(fall: number): EnforcerPose {
	const from = hurtAt(ACTS.hurt, 1);
	const gun = (side: Side): Aim => [
		mix(from.guns[side][0], LIES.guns[side][0], fall),
		mix(from.guns[side][1], LIES.guns[side][1], fall)
	];
	return {
		...from,
		arms: {
			L: armMix(from.arms.L, LIES.arms.L, fall),
			R: armMix(from.arms.R, LIES.arms.R, fall)
		},
		guns: { L: gun('L'), R: gun('R') },
		look: 0,
		eye: from.eye * (1 - clamp(fall * 1.4)),
		fallen: fall
	};
}

/** What moves one: its legs, and what of it could touch the ground. */
export interface EnforcerRig {
	readonly legs: EnforcerLegs;
	readonly touch: readonly { readonly node: TransformNode; readonly points: readonly Vector3[] }[];
	/** The node every joint hangs from, and where it stands. */
	readonly toes: readonly { readonly node: TransformNode; readonly point: Vector3 }[];
}
/** Ways to look for the corners that stick out furthest. */
const WAYS = Array.from({ length: 90 }, (_, n) => {
	const y = 1 - (2 * (n + 0.5)) / 90;
	const [r, a] = [Math.sqrt(1 - y * y), n * 2.399963];
	return new Vector3(r * Math.cos(a), y, r * Math.sin(a));
});
export function createEnforcerRig(model: EnforcerModel): EnforcerRig {
	const nodes = new Map(model.root.getChildTransformNodes(false).map((n) => [n.name, n]));
	/** A point of the model as it stands, as a joint has it. */
	const own = (joint: EnforcerJoint) => {
		const { at, turned } = model.stands(joint);
		const back = turned.conjugate();
		return (p: Vector3) => p.subtract(at).applyRotationQuaternionInPlace(back);
	};
	const touch = ENFORCER_JOINTS.map((joint) => {
		const corners = model.corners(joint);
		const out = new Set(
			WAYS.map((way) =>
				corners.reduce((a, b) => (Vector3.Dot(b, way) > Vector3.Dot(a, way) ? b : a))
			)
		);
		return { node: nodes.get(joint)!, points: [...out].map(own(joint)) };
	});
	const toes = (['L', 'R'] as const).map((side) => ({
		node: nodes.get(`Toe.${side}`)!,
		point: own(`Toe.${side}`)(model.lowest(`Toe.${side}`))
	}));
	return { legs: createEnforcerLegs(model), touch, toes };
}

/** The furthest its body comes down to keep its feet on the ground, m. */
const DIP = 1.4;
/** `pose`'s body, let down just as far as both legs need to reach their feet. */
function within(legs: EnforcerLegs, { body, feet }: EnforcerPose): BodyMove {
	const at = (dip: number): BodyMove => ({ ...body, up: (body.up ?? 0) - dip });
	const reach = (dip: number) =>
		(['L', 'R'] as const).every((side) => legs.stand(side, at(dip), feet[side]));
	if (reach(0)) return body;
	let [short, far] = [0, DIP];
	for (let n = 0; n < 10; n++) {
		const dip = (short + far) / 2;
		if (reach(dip)) far = dip;
		else short = dip;
	}
	return at(far);
}

/** Puts `model` as `pose` has it. Its place on the ground (`ahead`, `turned`) is the caller's. */
export function strike(model: EnforcerModel, pose: EnforcerPose, rig: EnforcerRig): void {
	const body = within(rig.legs, pose);
	const hold = ({ side = 0, up = 0, ahead = 0, pitch = 0, yaw = 0, roll = 0 }: BodyMove) => {
		model.shift(side, up, ahead);
		model.turn('Body', pitch, yaw, roll);
	};
	hold(body);
	model.turn('Eye', 0, pose.look);
	model.glow('eye', pose.eye);
	model.glow('chin', pose.chin);
	PORTS.forEach((port, n) => model.glow(port, pose.ports[n]!));
	for (const side of ['L', 'R'] as const) {
		const { arm, fore, claws } = pose.arms[side];
		model.turn(`Arm.${side}`, ...arm);
		model.turn(`Fore.${side}`, ...fore);
		for (const claw of ['Claw1', 'Claw2', 'Claw3'] as const) model.turn(`${claw}.${side}`, claws);
		model.turn(`Gun.${side}`, ...pose.guns[side]);
		rig.legs.stand(side, body, pose.feet[side]);
	}
	if (pose.fallen > 0) topple(model, pose.fallen, body, rig, hold);
}

const LEG = ['Thigh', 'Shin', 'Heel', 'Toe'] as const;
/** Over on to its face about its toes, which stay where they stood, its lowest part always on the ground. */
function topple(
	model: EnforcerModel,
	fall: number,
	stood: BodyMove,
	{ touch, toes }: EnforcerRig,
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
	const stiff = smooth(clamp(fall * 3));
	for (const side of ['L', 'R'] as const) {
		const was = LEG.map((n) => model.joint(`${n}.${side}`).clone());
		model.turn(`Thigh.${side}`, ...LIES.legs[side].thigh);
		model.turn(`Shin.${side}`, LIES.legs[side].shin);
		model.turn(`Heel.${side}`, 0);
		model.turn(`Toe.${side}`, 0);
		LEG.forEach((n, i) => {
			const joint = `${n}.${side}` as const;
			model.set(joint, Quaternion.Slerp(was[i]!, model.joint(joint), stiff));
		});
	}
	const over: BodyMove = {
		side: stood.side ?? 0,
		pitch: mix(stood.pitch ?? 0, LIES.body.pitch, fall),
		roll: mix(stood.roll ?? 0, LIES.body.roll, fall)
	};
	hold(over);
	settle();
	const ahead = stands - front();
	let low = Infinity;
	for (const { node, points } of touch)
		for (const point of points) low = Math.min(low, from({ node, point }).y);
	hold({ ...over, ahead, up: -low });
}
