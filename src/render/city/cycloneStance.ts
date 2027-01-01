// The Cyclone in armour, on its feet (#2915): how it stands, walks, aims, kicks
// and takes a blow. Its maker gave it one movement, the change, so the rest is
// made here, on where the change's last moment leaves it: the rider's own
// skeleton is posed, and every rigid part of the machine goes with the limb it
// ends up on.
//
// Feet are put where the ground is and the legs bend to reach them, so nothing
// slides: a foot is down for as much of the stride as it takes the ground to pass
// under it. The arms point the gun and the launchers along the look.
//
// Plain maths on the joints' own places in the file's frame (glTF: the front +z,
// the rider's left +x), so a test runs it without a scene. Every number is a guess
// (Taste.md), not yet seen by David.
import { clamp, smoothstep } from '../../core/math';
import { add, cross, dot, length, multiply, rotateVector, scale, sub } from '../../core/math';
import type { Quat, Vec3 } from '../../core/math';
import { swingAt, swingWay } from './armBladeSwing';
import {
	ARMOUR_MOVES,
	bootOff,
	kneeling,
	NO_MOVES,
	spreadLeg,
	tippedBy,
	type ArmourMoves
} from './armourMoves';
import type { FallPose } from './armourFall';
import { ARMOUR_SALVO, NO_SALVO, type SalvoPose } from './armourSalvo';
import { back, carry, turnAbout, unit, within, type JointAt } from './cycloneRider';

export const STANCE = {
	/** How far (m) it stands down on its knees, and how much further at a run. */
	sink: 0.045,
	crouch: 0.045,
	/** ...and further yet at a sprint, or its legs would not reach its longer step (#3303). */
	low: 0.03,
	/** The furthest a foot goes ahead of where it stands, and behind (m); and at a sprint (#3303). */
	step: 0.4,
	sprintStep: 0.52,
	/** How high a foot is lifted: at a walk, and more at a run (m). */
	lift: { walk: 0.09, run: 0.15 },
	/** From the ankle to the tip of the toes and to the heel (m): how far a tipped foot is held up, so neither goes into the road. */
	sole: { toe: 0.26, heel: 0.1 },
	/** The body's rise and fall, and its turn about its middle, each stride (m, radians). */
	bob: 0.03,
	sway: 0.07,
	/**
	 * How far it leans into its run (radians), hips and back together: at a jog,
	 * flat out (#3303, David: it was "too upright"), and at most to the side or
	 * back, where it goes no faster for lying down.
	 */
	lean: { jog: 0.21, sprint: 0.385, aside: 0.14 },
	/** The back bends this share of the look's tilt; the arms do the rest. */
	bend: 0.3,
	/**
	 * In a jump (#3299, #3694): lift the right knee forward with its lower leg tucked
	 * back while the left leg extends downward (leg-length shares from the hip, plus
	 * `lift` m hip rise so the extended boot clears the ground as it blends). `fall` is
	 * the share of the raised knee kept while descending; `toes` points the extended
	 * foot down (radians) and `raised.toes` aligns the tucked boot with its shin.
	 */
	air: {
		lift: 0.12,
		raised: { drop: 0.54, behind: 0.2, out: 0.09, toes: 0.85 },
		extended: { drop: 0.95, behind: 0.04, out: 0.1 },
		fall: 0.78,
		toes: 0.5
	},
	/**
	 * Sideways strafe pose while airborne (#3657): the trailing leg extends diagonally
	 * out to the side (`angle` radians from vertical, `reach` share of full leg length,
	 * `behind` share of leg length back) while the leading leg stays closer under the
	 * torso with a bent knee (`out`, `drop` and `behind` as shares of leg length).
	 */
	airStrafe: {
		extended: { angle: 0.68, reach: 0.95, behind: 0.06 },
		bent: { out: 0.04, drop: 0.6, behind: 0.14 }
	},
	squat: 0.3,
	/**
	 * Braced firing stance (#3695): feet planted wide with a staggered stride,
	 * hips lowered slightly so both knees bend, torso angled so the weapon
	 * shoulder leads toward the target, weapon arm raised to aim, and free arm
	 * held low and out for balance.
	 */
	brace: {
		sink: 0.105,
		wide: { gun: 0.2, free: 0.16 },
		stagger: { gun: -0.09, free: 0.12 },
		splay: { gun: 0.28, free: 0.2 },
		yaw: { hips: 0.14, chest: 0.24 },
		lean: 0.07
	},
	/**
	 * Skidding to a stop (#3372): how far it leans back against the way it goes
	 * (radians), how far down it sits and how far that way each heel is dug in (m),
	 * its toes up (radians).
	 */
	skid: { lean: 0.56, sink: 0.24, reach: [0.62, 0.32], toes: 0.4 },
	/**
	 * Gliding at a sprint (#3393): how far off the ground its soles are and how far each
	 * foot trails (m), its toes hanging (radians). Nothing of it moves with a stride.
	 */
	hover: { lift: 0.13, trail: [0.12, 0.3], toes: 0.35 },
	/**
	 * Destroyed, on both its knees (#4089): how far down it is, and further as it sags (m), how
	 * far it leans over them, its back bends and its head hangs (radians), and how far apart its
	 * knees are and its ankles behind its hips (m).
	 */
	knees: { sink: 0.58, sag: 0.05, lean: 0.12, bow: 0.5, head: 0.95, wide: 0.07, behind: 0.32 },
	/** How far up the arms are while nothing is fired: 0 hanging .. 1 on the look. */
	ready: 0.55,
	/** A round's kick back along the arm (m); a blow's jolt through the back (radians). */
	kick: 0.035,
	jolt: 0.4
} as const;

/** What it is doing, all of it read off the run. */
export interface StancePose {
	/** Footfalls so far, fractional: a foot comes down at each whole one. */
	readonly stride: number;
	/** How far apart they are now (m). */
	readonly pace: number;
	/** Its speed ahead and to its right (m/s), and the speed of its jog. */
	readonly ahead: number;
	readonly right: number;
	readonly jog: number;
	/** The speed of its sprint: over its jog it steps longer. Absent: it has none. */
	readonly sprint?: number;
	/** How far its body leans ahead and to its right (radians, `leanOf`). */
	readonly lean: { readonly ahead: number; readonly right: number };
	/** The look's tilt, + up (radians). */
	readonly pitch: number;
	/** The gun on the look: 0 .. 1; and its kick, 1 as it fires .. 0. */
	readonly aim: number;
	readonly kick: number;
	/** Braced firing stance (#3695): 0 .. 1. Absent: follows `aim`. */
	readonly brace?: number;
	/** The launchers on the look: 0 .. 1. */
	readonly launch: number;
	/** A blow just landed: 1 .. 0. */
	readonly hurt: number;
	/** Off the ground in a jump (#3299): 0 .. 1, and still going up: 1 .. 0. Absent: on it. */
	readonly air?: number;
	readonly rise?: number;
	/** Sideways strafe while airborne (#3657): -1 left .. +1 right. Absent: none. */
	readonly airStrafe?: number;
	/** On its knees from a hard landing: 1 .. 0. */
	readonly squat?: number;
	/** Skidding on its heels (#3372): 0 .. 1. Absent: it is not. */
	readonly skid?: number;
	/** Gliding on its jets (#3393): 0 .. 1. Absent: on its feet. */
	readonly hover?: number;
	/** How much of its run its legs do: 0 none .. 1 all of it. Absent: all that `hover` leaves. */
	readonly steps?: number;
	/** Ms since its right arm began to swing the blade (#3817). Absent: it does not. */
	readonly slash?: number;
	/** A boot drop, a bank, a knock or the change's end (#4087, ./armourMoves). Absent: as it was before them. */
	readonly moves?: ArmourMoves;
	/** Bracing for its missiles, rocked back by them, and their panels (#4088, ./armourSalvo). Absent: none of it. */
	readonly salvo?: SalvoPose;
	/** Going down on both its knees, destroyed (#4089, ./armourFall). Absent: it is not. */
	readonly fall?: FallPose;
	/** Seconds, for its breathing. */
	readonly time: number;
	/** Out of the change's last moment and into its own stance: 0 .. 1. */
	readonly settle: number;
}
export const STANDING: StancePose = {
	stride: 0,
	pace: 1,
	ahead: 0,
	right: 0,
	jog: 10,
	lean: { ahead: 0, right: 0 },
	pitch: 0,
	aim: 0,
	kick: 0,
	launch: 0,
	hurt: 0,
	time: 0,
	settle: 1
};

/** The lean it runs with at `ahead` and `right` m/s: none standing, and more the faster it goes. */
export function leanOf(
	ahead: number,
	right: number,
	jog: number,
	sprint = jog
): StancePose['lean'] {
	const { lean } = STANCE;
	const speed = Math.hypot(ahead, right);
	if (speed < 1e-3) return { ahead: 0, right: 0 };
	const run = clamp(speed / jog, 0, 1);
	const over = speed > jog ? clamp((speed - jog) / (sprint - jog), 0, 1) : 0;
	const most = run * (lean.jog + (lean.sprint - lean.jog) * over);
	const aside = run * lean.aside;
	return {
		ahead: (ahead / speed) * (ahead > 0 ? most : aside),
		right: (right / speed) * aside
	};
}

/** A joint of either skeleton as the change leaves it. */
export interface StanceJoint extends JointAt {
	readonly name: string;
	/** Its parent's name; null for one that hangs on the model itself. */
	readonly parent: string | null;
}

/** Which limb each part of the machine is on once it stands; the rest is on its chest. */
const ON: Readonly<Record<string, readonly string[]>> = {
	upper_arm: [
		...['Part.Cylinder089', 'Part.Cylinder090', 'Part.suspencion_Der002', 'Part.suspencion_Der003'],
		...[
			'Part.suspension_izq002',
			'Part.suspension_izq003',
			'Part.HombLuces004',
			'Part.HombLuces005'
		]
	],
	lower_arm: ['Part.Gengon008', 'Part.Gengon009', 'Part.Arma002'],
	upper_leg: ['Part.COSTIZ004', 'Part.COSTIZ005'],
	hips: [
		...['Part.entrepierna002', 'Part.flap_pelvis004', 'Part.flap_pelvis005', 'Part.C-Ext011'],
		...['Part.Hose019', 'Part.Hose020', 'Part.Hose021', 'Part.Hose022', 'Part.Hose023'],
		'Part.Hose024'
	]
};
const SIDED = new Set(['upper_arm', 'lower_arm', 'upper_leg']);
/** The way the gun and the launchers point along the right forearm as it hangs, in the file's frame; the left's is its mirror. */
const BARREL = unit({ x: -0.41, y: -0.73, z: 0.54 });
/** The upper arm, up: the elbow forward of the side it hangs on. */
const ELBOW = unit({ x: -0.42, y: -0.72, z: 0.55 });
/** Braced firing stance arms (right side; mirrored for left, #3695): weapon arm raised to aim, free arm low and out for balance. */
const AIM_ELBOW = unit({ x: -0.26, y: -0.18, z: 0.95 });
const FREE_UPPER = unit({ x: -0.74, y: -0.64, z: -0.2 });
const FREE_FORE = unit({ x: -0.76, y: -0.64, z: -0.1 });
/** On one knee (#4087), the free arm is swept out behind it, right side: what it holds would go into the ground. */
const SWEPT_UPPER = unit({ x: -0.72, y: -0.45, z: -0.5 });
const SWEPT_FORE = unit({ x: -0.72, y: -0.22, z: -0.66 });
/** Hanging from a bowed back (#4089), right side: what they hold lies ahead of its knees. */
const LIMP_UPPER = unit({ x: -0.32, y: -0.94, z: 0.1 });
const LIMP_FORE = unit({ x: -0.1, y: -0.33, z: 0.94 });

const X = { x: 1, y: 0, z: 0 };
const Y = { x: 0, y: 1, z: 0 };
const Z = { x: 0, y: 0, z: 1 };
const NONE: Quat = { x: 0, y: 0, z: 0, w: 1 };
const flip = ({ x, y, z }: Vec3): Vec3 => ({ x: -x, y, z });
/** `k` of the way from `a` to `b`. */
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => (k ? add(a, scale(sub(b, a), k)) : a);

/** The way from one place to another: turned, then moved. */
interface Move {
	readonly turn: Quat;
	readonly by: Vec3;
}
const STAY: Move = { turn: NONE, by: { x: 0, y: 0, z: 0 } };
const moved = (m: Move, p: Vec3): Vec3 => add(m.by, rotateVector(m.turn, p));
/** Turned by `q` about where `p` has got to, on top of `m`. */
const about = (m: Move, p: Vec3, q: Quat): Move => {
	const at = moved(m, p);
	const turn = multiply(q, m.turn);
	return { turn, by: sub(at, rotateVector(turn, p)) };
};

/** `k` of the way from no turn at all to `q`. */
function part(q: Quat, k: number): Quat {
	const s = q.w < 0 ? -1 : 1;
	const n = Math.hypot(q.x, q.y, q.z);
	if (n < 1e-9) return NONE;
	return turnAbout(scale({ x: q.x, y: q.y, z: q.z }, s / n), 2 * Math.atan2(n, q.w * s) * k);
}
/** The least turn that takes `a` to `b`, both unit. */
function least(a: Vec3, b: Vec3): Quat {
	const c = cross(a, b);
	return length(c) < 1e-6 ? NONE : carry(a, unit(c), b, unit(c));
}

export interface Stance {
	/** Every joint of both skeletons in its parent, posed. */
	at(pose: StancePose): ReadonlyMap<string, JointAt>;
	/** Where a joint is then, in the model's frame: for a test, and the muzzle. */
	place(name: string, pose: StancePose): Vec3;
	/** The limb a part is on. */
	readonly limb: (name: string) => string;
}

/** What is a machine's own: which arm its gun is on, whether its launchers are on its arms, which then come up for them, and its boots. */
export interface StanceArms {
	readonly gun: 'L' | 'R';
	readonly launchers: boolean;
	/** Its boots, as `STANCE.sole`. */
	readonly sole: { readonly toe: number; readonly heel: number };
}
const MACHINE: StanceArms = { gun: 'R', launchers: true, sole: STANCE.sole };

/** Its stances, from both skeletons at the end of the change; null where a file lacks a joint it needs. */
export function cycloneStance(
	joints: readonly StanceJoint[],
	arms: StanceArms = MACHINE
): Stance | null {
	const byName = new Map(joints.map((j) => [j.name, j]));
	const rest = new Map<string, JointAt>();
	const restOf = (name: string): JointAt | null => {
		const known = rest.get(name);
		if (known) return known;
		const j = byName.get(name);
		if (!j) return null;
		const over = j.parent === null ? null : restOf(j.parent);
		const at = over ? within(over, j) : { at: j.at, turn: j.turn };
		rest.set(name, at);
		return at;
	};
	for (const j of joints) restOf(j.name);
	const needed = ['hips', 'spine', 'chest', 'head'].concat(
		['L', 'R'].flatMap((s) =>
			['upper_arm', 'lower_arm', 'hand', 'upper_leg', 'lower_leg', 'foot'].map((n) => `${n}_${s}`)
		)
	);
	if (needed.some((n) => !rest.has(n))) return null;
	const place = (name: string) => rest.get(name)!.at;
	const limbOf = new Map<string, string>();
	for (const j of joints) {
		if (!j.name.startsWith('Part.') && !/^(Steer|Hub|Wheel)/.test(j.name)) continue;
		const on = Object.keys(ON).find((limb) => ON[limb]!.includes(j.name)) ?? 'chest';
		limbOf.set(j.name, SIDED.has(on) ? `${on}_${place(j.name).x > 0 ? 'L' : 'R'}` : on);
	}

	/** How each joint of the rider's has moved from where the change left it. */
	const moves = (p: StancePose): Map<string, Move> => {
		const out = new Map<string, Move>();
		const speed = Math.hypot(p.ahead, p.right);
		const air = p.air ?? 0;
		const skid = p.skid ?? 0;
		const m = p.moves ?? NO_MOVES;
		const { kneel, shove } = m;
		const M = ARMOUR_MOVES;
		// Destroyed, it goes down on both its knees (#4089).
		const { knees: fallen, bow } = p.fall ?? { knees: 0, bow: 0 };
		const D = STANCE.knees;
		// Square on to its salvo (#4088), and rocked back by it.
		const S = ARMOUR_SALVO;
		const { rock } = p.salvo ?? NO_SALVO;
		const square = (p.salvo ?? NO_SALVO).square * (1 - skid);
		// Off the ground in a jump, that is all it is.
		const hover = (p.hover ?? 0) * (1 - air);
		const feet = (1 - air) * (1 - skid) * (1 - kneel) * (1 - m.caught) * (1 - fallen);
		const going = smoothstep(0.2, 1.4, speed) * feet * (p.steps ?? 1 - hover);
		const run = clamp(speed / p.jog, 0, 1) * feet;
		const way = speed > 1e-3 ? { x: -p.right / speed, z: p.ahead / speed } : { x: 0, z: 1 };
		// A foot is down while the ground goes by from as far ahead as it reaches to as far behind.
		const over = p.sprint && speed > p.jog ? clamp((speed - p.jog) / (p.sprint - p.jog), 0, 1) : 0;
		const step = STANCE.step + (STANCE.sprintStep - STANCE.step) * over;
		const reach = Math.min(step, p.pace * 0.6);
		const down = clamp(reach / p.pace, 0.15, 0.6);
		const slash = swingAt(p.slash);
		const breath = Math.sin(p.time * 1.7) * 0.006 * (1 - going);
		const bob = -STANCE.bob * going * Math.cos(2 * Math.PI * (p.stride - down));
		const hips = place('hips');
		// Back against a skid, whichever way it faces: never into it.
		const lean = {
			ahead:
				p.lean.ahead * (1 - skid) * (1 - m.brake) * (1 - m.caught) -
				way.z * STANCE.skid.lean * skid +
				shove.ahead * M.shove.lean +
				kneel * M.kneel.lean +
				fallen * D.lean,
			right:
				p.lean.right * (1 - skid) * (1 - m.brake) * (1 - m.caught) +
				way.x * STANCE.skid.lean * skid +
				shove.right * M.shove.lean
		};
		const hurt = p.moves ? 0 : p.hurt;
		const jolt = STANCE.jolt * hurt * hurt;
		const sway = STANCE.sway * going * Math.sin(Math.PI * p.stride);
		// Braced firing stance (#3695): full wide stance when grounded & still; upper body still aims on the move or in the air.
		const brace = clamp(p.brace ?? p.aim, 0, 1) * (1 - skid) * p.settle;
		// Its change ends in the same stance (#4087), a skid's legs as wide as they can be.
		const ready = m.ready * p.settle;
		const stood = (1 - air) * (1 - hover) * (1 - going) * (1 - kneel) * (1 - fallen);
		const legs = stood * (1 - m.caught * m.boot.out);
		const planted = Math.max(brace, ready * (1 - skid), square) * legs;
		const wide = Math.max(planted, ready * skid * M.ready.skid * (1 - air));
		const gunSign = arms.gun === 'L' ? 1 : -1;
		const squat = clamp(p.squat ?? 0, 0, 1);
		const squatDrop = STANCE.squat * squat * (1 - hover) * (1 - kneel);
		const braceDrop = STANCE.brace.sink * planted * (1 - 0.6 * squat);
		const sink: Move = {
			turn: NONE,
			by: {
				x: -shove.right * M.shove.by,
				y:
					bob +
					breath +
					STANCE.air.lift * air +
					STANCE.hover.lift * hover -
					STANCE.sink * p.settle -
					STANCE.crouch * run -
					STANCE.low * over * (1 - air) * (1 - skid) * (1 - hover) -
					STANCE.skid.sink * skid -
					squatDrop -
					braceDrop -
					0.06 * hurt -
					S.sink * square * (1 - 0.5 * rock) * legs * (1 - squat) -
					M.kneel.sink * kneel * (1 - fallen) -
					D.sink * fallen -
					D.sag * bow -
					M.shove.give * m.boot.out -
					M.ready.dip * m.dip * ready * (1 - air) * (1 - going) * (1 - hover) +
					M.pivot.rise * Math.abs(m.tip.right),
				z: -jolt * 0.2 + shove.ahead * M.shove.by - S.rock.by * rock * legs
			}
		};
		const hipYaw = sway - gunSign * STANCE.brace.yaw.hips * planted * (1 - square);
		const tilt = multiply(
			tippedBy({ ahead: lean.ahead * 0.4, right: shove.right * M.shove.lean * 0.4 }),
			turnAbout(Y, hipYaw)
		);
		// Banking in a glide, all of it goes over at once, legs and back (#4087).
		const banked = tippedBy(m.tip);
		const pivot = { x: 0, y: M.pivot.up, z: 0 };
		const tip: Move = { turn: banked, by: sub(pivot, rotateVector(banked, pivot)) };
		const upright = about(sink, hips, tilt);
		const hip: Move = { turn: multiply(banked, upright.turn), by: moved(tip, upright.by) };
		out.set('hips', hip);
		const bend =
			lean.ahead * 0.6 +
			STANCE.brace.lean * brace +
			M.ready.lean * ready * (1 - brace) * (1 - skid) +
			S.lean * square * (1 - rock) -
			S.rock.lean * rock +
			D.bow * bow -
			p.pitch * STANCE.bend -
			jolt;
		const chestYaw =
			-2 * sway -
			gunSign *
				STANCE.brace.yaw.chest *
				Math.max(brace, planted) *
				(1 - 0.45 * going) *
				(1 - square) +
			// Its shoulders go round with the blade (#3817).
			slash.held * slash.yaw * 0.3;
		const twist = multiply(
			turnAbout(Y, chestYaw),
			multiply(turnAbout(X, bend), turnAbout({ x: 0, y: 0, z: 1 }, lean.right * 0.6))
		);
		const chest = about(hip, place('spine'), twist);
		for (const n of ['spine', 'ribs', 'chest', 'shoulder_L', 'shoulder_R', 'neck'])
			out.set(n, chest);
		// The head stays on the look.
		out.set(
			'head',
			about(
				chest,
				place('head'),
				multiply(turnAbout(X, D.head * bow - p.pitch * (1 - bow)), back(chest.turn))
			)
		);

		for (const side of ['L', 'R'] as const) {
			// ---- a leg: the foot where the ground is, the hip where the body is, the knee between ----
			const [thigh, knee, ankle] = [`upper_leg_${side}`, `lower_leg_${side}`, `foot_${side}`].map(
				place
			) as [Vec3, Vec3, Vec3];
			const turnOfIt = p.stride / 2 + (side === 'L' ? 0 : 0.5);
			const phase = turnOfIt - Math.floor(turnOfIt);
			const swing = phase < down ? 0 : (phase - down) / (1 - down);
			const along = phase < down ? 1 - (2 * phase) / down : -1 + 2 * smoothstep(0, 1, swing);
			const high = Math.sin(Math.PI * swing) * (STANCE.lift.walk + STANCE.lift.run * run);
			// Flat on the road; toes down as it is picked up, up as it comes down.
			const tips = Math.min(1, swing / 0.12, (1 - swing) / 0.12);
			const strafe = clamp(p.airStrafe ?? 0, -1, 1) * air * (1 - m.drop) * (1 - ready);
			const strafeAmt = Math.abs(strafe);
			const airToe =
				side === 'R'
					? STANCE.air.raised.toes * (1 - strafeAmt) + STANCE.air.toes * strafeAmt
					: STANCE.air.toes;
			// Both boots flat for a boot drop, its legs spread out of the change (#4087).
			const airToes = airToe * (1 - m.drop) * (1 - ready) + M.spread.toes * ready * (1 - m.drop);
			/** How far down that knee is, and so its toes tucked under. */
			const under = Math.max(fallen, side === 'R' ? kneel : 0);
			const toe =
				going * tips * 0.5 * Math.cos(Math.PI * swing) * (0.4 + run * 0.6) * Math.sign(way.z || 1) +
				airToes * air * (1 - under) +
				M.kneel.toes * under +
				STANCE.hover.toes * hover -
				STANCE.skid.toes * skid * way.z;
			const k = side === 'L' ? 0 : 1;
			// Ahead of it skidding, behind it gliding, whichever way it goes.
			const dug =
				STANCE.skid.reach[k]! * skid - STANCE.hover.trail[k]! * hover + M.trail.dig * m.brake;
			const off = bootOff(m, side);
			const clears = Math.sin(Math.abs(toe)) * (toe > 0 ? arms.sole.toe : arms.sole.heel);
			const from = moved(hip, thigh);
			const [la, lb] = [length(sub(knee, thigh)), length(sub(ankle, knee))];
			const legLen = la + lb;
			const outSign = side === 'L' ? 1 : -1;
			const isGun = side === arms.gun;
			const wideOff = outSign * (isGun ? STANCE.brace.wide.gun : STANCE.brace.wide.free) * wide;
			const stagOff = (isGun ? STANCE.brace.stagger.gun : STANCE.brace.stagger.free) * planted;
			const groundTo = {
				x: ankle.x + way.x * (along * reach * going + dug) + wideOff + off.x,
				y:
					ankle.y +
					high * going +
					STANCE.hover.lift * hover +
					clears * (1 - air) * (1 - kneel) * (1 - fallen) +
					off.y,
				z: ankle.z + way.z * (along * reach * going + dug) + stagOff + off.z
			};
			let baseTo = groundTo;
			if (air > 0) {
				const { raised, extended: ext, fall } = STANCE.air;
				const tuck = fall + (1 - fall) * (p.rise ?? 0);
				// One-knee-up jump pose (#3694): right knee lifted forward with shin tucked back, left leg extended downward.
				const oneKnee =
					side === 'R'
						? {
								x: from.x + outSign * raised.out * legLen,
								y: from.y - (ext.drop + (raised.drop - ext.drop) * tuck) * legLen,
								z: from.z - (ext.behind + (raised.behind - ext.behind) * tuck) * legLen
							}
						: {
								x: from.x + outSign * ext.out * legLen,
								y: from.y - ext.drop * legLen,
								z: from.z - ext.behind * legLen
							};
				const spread = mix(oneKnee, add(from, spreadLeg(side, legLen)), ready);
				// A boot drop comes down on both together (#4087).
				const both = {
					x: from.x + outSign * ext.out * legLen,
					y: from.y - 0.93 * legLen,
					z: from.z
				};
				const jumpTo = mix(spread, both, m.drop);
				baseTo = {
					x: groundTo.x + (jumpTo.x - groundTo.x) * air,
					y: groundTo.y + (jumpTo.y - groundTo.y) * air,
					z: groundTo.z + (jumpTo.z - groundTo.z) * air
				};
			}
			// Airborne sideways strafe (#3657): trailing leg extended diagonally out, leading leg bent under torso.
			const extended = strafe > 0 === (side === 'L');
			let to = baseTo;
			let footRoll = 0;
			if (strafeAmt > 0) {
				const cfg = STANCE.airStrafe;
				const strafeTo = extended
					? {
							x: from.x + outSign * Math.sin(cfg.extended.angle) * cfg.extended.reach * legLen,
							y: from.y - Math.cos(cfg.extended.angle) * cfg.extended.reach * legLen,
							z: from.z - cfg.extended.behind * legLen
						}
					: {
							x: from.x + outSign * cfg.bent.out * legLen,
							y: from.y - cfg.bent.drop * legLen,
							z: from.z - cfg.bent.behind * legLen
						};
				to = {
					x: baseTo.x + (strafeTo.x - baseTo.x) * strafeAmt,
					y: baseTo.y + (strafeTo.y - baseTo.y) * strafeAmt,
					z: baseTo.z + (strafeTo.z - baseTo.z) * strafeAmt
				};
				if (extended) footRoll = outSign * cfg.extended.angle * strafeAmt;
			}
			// Tipped with the rest of it; and on one knee, where that puts it, never under the ground.
			to = moved(tip, { ...to, y: to.y + M.pivot.rise * Math.abs(m.tip.right) });
			const knees = kneeling(side, ankle, from);
			if (kneel || fallen) {
				// Up as its toes go under: a boot's tip never goes into the road on the way.
				const tucked = M.kneel.toes * under;
				const clear = ankle.y * Math.cos(tucked) + arms.sole.toe * Math.sin(tucked);
				const both = { x: ankle.x + outSign * D.wide, y: M.kneel.ankle, z: from.z - D.behind };
				to = mix(mix(to, knees.to, kneel), both, fallen);
				to = { ...to, y: Math.max(to.y, clear) };
			}
			const span = sub(to, from);
			const far = clamp(length(span), Math.abs(la - lb) + 1e-3, la + lb - 1e-3);
			const u = unit(span);
			// The knee goes the way the body faces, and a little out (wider over splayed feet when braced).
			const stands = { x: outSign * (0.25 + 0.35 * planted), y: 0, z: 1 };
			const kneed = { x: outSign * 0.1, y: -1, z: 0.6 };
			const pole = mix(mix(stands, knees.pole, kneel), kneed, fallen);
			const out0 = unit(sub(pole, scale(u, dot(pole, u))));
			const near = (la * la - lb * lb + far * far) / (2 * far);
			const bent = add(scale(u, near), scale(out0, Math.sqrt(Math.max(0, la * la - near * near))));
			const upper = about(
				{ turn: hip.turn, by: hip.by },
				thigh,
				least(unit(rotateVector(hip.turn, sub(knee, thigh))), unit(bent))
			);
			const shin = sub(add(from, scale(u, far)), add(from, bent));
			const lower = about(
				upper,
				knee,
				least(unit(rotateVector(upper.turn, sub(ankle, knee))), unit(shin))
			);
			out.set(`upper_leg_${side}`, upper);
			out.set(`lower_leg_${side}`, lower);
			const footYaw =
				outSign * (isGun ? STANCE.brace.splay.gun : STANCE.brace.splay.free) * planted;
			let footTilt =
				footRoll !== 0 ? multiply(turnAbout(Z, footRoll), turnAbout(X, toe)) : turnAbout(X, toe);
			if (footYaw !== 0) footTilt = multiply(turnAbout(Y, footYaw), footTilt);
			footTilt = multiply(banked, footTilt);
			const flat = multiply(footTilt, back(lower.turn));
			const foot = about(lower, ankle, flat);
			out.set(`foot_${side}`, foot);
			out.set(`toe_${side}`, foot);

			// ---- an arm: up and along the look, as far as what it holds is wanted ----
			const [shoulder, elbow] = [`upper_arm_${side}`, `lower_arm_${side}`].map(place) as [
				Vec3,
				Vec3
			];
			const guns = side === arms.gun;
			const launch = arms.launchers ? p.launch : 0;
			const mine = guns ? Math.max(p.aim, launch) : launch;
			// Thrown off its balance, or ready for a fight, that arm is out too (#4087).
			const rocked = Math.hypot(shove.ahead, shove.right);
			const free =
				Math.max(brace, 0.8 * planted, 0.7 * rocked, 0.8 * square) * (1 - kneel) * (1 - fallen);
			// Squaring its shoulders, both are.
			const freeBrace = (guns ? 0.8 * square * (1 - kneel) * (1 - fallen) : free) * (1 - mine);
			const limp = Math.max(bow, 0.5 * fallen);
			const swept = guns ? 0 : kneel * (1 - mine);
			const held = STANCE.ready * (guns ? 1 : 0.7) * p.settle;
			const up = held + (1 - held) * mine;
			const idle =
				(1 - mine) *
				(1 - freeBrace) *
				going *
				0.35 *
				Math.sin(Math.PI * p.stride) *
				(side === 'L' ? -1 : 1);
			const [arm, barrel] = side === 'R' ? [ELBOW, BARREL] : [flip(ELBOW), flip(BARREL)];
			const bone = sub(elbow, shoulder);
			const raised = least(unit(bone), arm);
			const baseUpArm = about(chest, shoulder, multiply(turnAbout(X, idle), part(raised, up)));
			let upArm = baseUpArm;
			if (guns && p.aim > 0) {
				const aimArm = rotateVector(
					turnAbout(X, -p.pitch * 0.6),
					side === 'R' ? AIM_ELBOW : flip(AIM_ELBOW)
				);
				const baseDir = unit(rotateVector(baseUpArm.turn, bone));
				const wantDir = unit(add(scale(baseDir, 1 - p.aim), scale(aimArm, p.aim)));
				upArm = about(baseUpArm, shoulder, least(baseDir, wantDir));
			} else if (freeBrace > 0) {
				const freeUpper = side === 'R' ? FREE_UPPER : flip(FREE_UPPER);
				const baseDir = unit(rotateVector(baseUpArm.turn, bone));
				const wantDir = unit(add(scale(baseDir, 1 - freeBrace), scale(freeUpper, freeBrace)));
				upArm = about(baseUpArm, shoulder, least(baseDir, wantDir));
			}
			if (swept > 0) {
				const now = unit(rotateVector(upArm.turn, bone));
				const down = side === 'R' ? SWEPT_UPPER : flip(SWEPT_UPPER);
				upArm = about(upArm, shoulder, least(now, unit(mix(now, down, swept))));
			}
			if (limp > 0) {
				const now = unit(rotateVector(upArm.turn, bone));
				const hangs = side === 'R' ? LIMP_UPPER : flip(LIMP_UPPER);
				upArm = about(upArm, shoulder, least(now, unit(mix(now, hangs, limp))));
			}
			const look = { x: 0, y: Math.sin(p.pitch), z: Math.cos(p.pitch) };
			// Not quite up, it points at the ground ahead; in a braced stance, the free arm stays low and out.
			const low = unit({ x: 0, y: -0.75, z: 0.66 });
			const freeFore = side === 'R' ? FREE_FORE : flip(FREE_FORE);
			const rested =
				freeBrace > 0 ? unit(add(scale(low, 1 - freeBrace), scale(freeFore, freeBrace))) : low;
			const sweptFore = side === 'R' ? SWEPT_FORE : flip(SWEPT_FORE);
			const sweeps = swept > 0 ? unit(mix(rested, sweptFore, swept)) : rested;
			const limpFore = side === 'R' ? LIMP_FORE : flip(LIMP_FORE);
			const restPoint = limp > 0 ? unit(mix(sweeps, limpFore, limp)) : sweeps;
			const point = unit(add(scale(look, mine), scale(restPoint, 1 - mine)));
			const turn = least(barrel, point);
			const fore = about(
				upArm,
				elbow,
				multiply(
					part(turn, Math.max(0.75 * p.settle, mine, freeBrace, swept, limp)),
					back(upArm.turn)
				)
			);
			const kick = guns ? p.kick * STANCE.kick : 0;
			let lowerArm: Move = { turn: fore.turn, by: add(fore.by, scale(point, -kick)) };
			if (side === 'R' && slash.held > 0) {
				// The blade's swing (#3817): the elbow a little behind it, the blade out along the way it points.
				const { held: by, yaw } = slash;
				const upWas = unit(rotateVector(upArm.turn, bone));
				const upTo = swingWay(yaw * 0.7, 0.1);
				upArm = about(upArm, shoulder, part(least(upWas, upTo), by));
				const bladeWas = unit(rotateVector(lowerArm.turn, barrel));
				const bladeTo = swingWay(yaw);
				const turned = multiply(part(least(bladeWas, bladeTo), by), lowerArm.turn);
				lowerArm = about(upArm, elbow, multiply(turned, back(upArm.turn)));
			}
			out.set(`upper_arm_${side}`, upArm);
			out.set(`lower_arm_${side}`, lowerArm);
			out.set(`hand_${side}`, lowerArm);
		}
		return out;
	};

	/** Where every joint is then, in the model's frame. */
	const placed = (p: StancePose): Map<string, JointAt> => {
		const by = moves(p);
		const out = new Map<string, JointAt>();
		for (const j of joints) {
			const was = rest.get(j.name)!;
			const m = by.get(limbOf.get(j.name) ?? j.name) ?? STAY;
			out.set(j.name, { at: moved(m, was.at), turn: multiply(m.turn, was.turn) });
		}
		return out;
	};
	return {
		at(p) {
			const all = placed(p);
			const out = new Map<string, JointAt>();
			for (const j of joints) {
				const { at, turn } = all.get(j.name)!;
				const over = j.parent === null ? null : all.get(j.parent);
				if (!over) {
					out.set(j.name, { at, turn });
					continue;
				}
				const off = back(over.turn);
				out.set(j.name, { at: rotateVector(off, sub(at, over.at)), turn: multiply(off, turn) });
			}
			return out;
		},
		place: (name, p) => placed(p).get(name)?.at ?? { x: 0, y: 0, z: 0 },
		limb: (name) => limbOf.get(name) ?? name
	};
}
