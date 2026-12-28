// How the armoured riders move (#3248, Rook #3249 and Rand #3250): one set of moves, and a `RiderBuild`
// for how each is made. Its back, its arms and its launchers go as the
// player's own armour's do (./cycloneStance), from a rest of its own: its knees a little
// bent, its launchers turned the way that armour's hang. Its feet are put where the ground
// is (./jointedMoves) and its legs bend to reach them, the heel coming up when it must.
//
// Every number is a guess (Taste.md), not yet seen by David.
import type { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Quaternion as Q, Vector3 } from '@babylonjs/core/Maths/math.vector';
import {
	add,
	cross,
	dot,
	length,
	multiply,
	rotateVector,
	scale,
	slerp,
	sub,
	type Quat,
	type Vec3
} from '../../core/math';
import { RIDER_JOINTS, type ArmouredRiderModel, type RiderJoint } from './armouredRiderModel';
import { back, carry, turnAbout, unit, type JointAt } from './cycloneRider';
import {
	cycloneStance,
	STANDING,
	type Stance,
	type StanceArms,
	type StanceJoint,
	type StancePose
} from './cycloneStance';
import { feetOf, held, pace, smooth, step, type FootPlace, type Gait } from './jointedMoves';

type Side = 'L' | 'R';
const SIDES = ['L', 'R'] as const;

/** What is a rider's own: its size, its stride and what it fires. */
export interface RiderBuild {
	/** From the file's straight legs to how it stands (m): down, each foot out, and forward. */
	readonly down: number;
	readonly out: number;
	readonly fore: number;
	/** How far its hips give, up or down, against his: less on shorter legs. */
	readonly give: number;
	/** Its arms held out from the sides (radians), clear of what comes up between them. */
	readonly arms: number;
	/** Its walk toward you and its run back (m). */
	readonly far: number;
	readonly walk: Going;
	readonly run: Going;
	/** Half round, in so many steps. */
	readonly turn: Omit<Going, 'seconds' | 'ease'>;
	/** What it fires: a launcher on each arm, the gun in its right hand, or the one on its left arm; when (s); and how far that is thrown back (m). */
	readonly fires: 'launchers' | 'gun' | 'left';
	readonly shots: readonly number[];
	readonly kick: number;
	/** The way what is on its left arm points in the file; the right's is the mirror. */
	readonly barrel: Vec3;
	/** A foot's front edge from its ankle (m), and how far the foot points out (radians): what it tips on. */
	readonly toe: Vec3 & { readonly splay: number };
}
interface Going {
	readonly steps: number;
	readonly air: number;
	readonly high: number;
	readonly seconds: number;
	readonly ease: number;
}

export const RIDER: RiderBuild = {
	down: 0.045,
	out: 0.03,
	fore: 0.07,
	give: 1,
	// Its launchers are wide, and its knees come up between them.
	arms: 0.25,
	far: 4.4,
	walk: { steps: 9, air: 0.85, high: 0.1, seconds: 4.2, ease: 0.35 },
	run: { steps: 8, air: 0.95, high: 0.12, seconds: 2.8, ease: 0.35 },
	turn: { steps: 6, air: 0.8, high: 0.09 },
	fires: 'launchers',
	shots: [1.25, 2.05],
	kick: 0.045,
	barrel: unit({ x: 0.023, y: -0.929, z: 0.371 }),
	toe: { x: 0.16, y: -0.339, z: 0.42, splay: 0.38 }
};
/** Rook (#3249): shorter in the leg, so more steps to the same ground, and quicker ones. */
export const ROOK: RiderBuild = {
	down: 0.015,
	out: 0.05,
	fore: 0.08,
	give: 0.3,
	arms: 0.2,
	far: 4,
	walk: { steps: 12, air: 0.85, high: 0.06, seconds: 4, ease: 0.35 },
	run: { steps: 10, air: 0.95, high: 0.05, seconds: 3, ease: 0.35 },
	turn: { steps: 8, air: 0.8, high: 0.08 },
	fires: 'gun',
	shots: [1.25, 1.7, 2.15],
	kick: 0.03,
	// tools/assets/blender/rook_cyclone.py prints it.
	barrel: unit({ x: 0.4766, y: -0.8731, z: 0.1027 }),
	toe: { x: 0.191, y: -0.339, z: 0.353, splay: 0.42 }
};
/** Rand (#3250): the gun is on his left arm, and the blade on his right stays down. */
export const RAND: RiderBuild = {
	down: 0.045,
	out: 0.03,
	fore: 0.05,
	give: 0.6,
	arms: 0.2,
	far: 4.4,
	walk: { steps: 10, air: 0.85, high: 0.08, seconds: 4.2, ease: 0.35 },
	run: { steps: 9, air: 0.95, high: 0.09, seconds: 2.9, ease: 0.35 },
	turn: { steps: 7, air: 0.8, high: 0.08 },
	fires: 'left',
	shots: [1.25, 1.7, 2.15],
	kick: 0.04,
	// tools/assets/blender/rand_cyclone.py prints it.
	barrel: unit({ x: 0.3006, y: -0.901, z: 0.3128 }),
	toe: { x: 0.21, y: -0.37, z: 0.42, splay: 0.42 }
};

/** As the player's armour has its left launcher hang (cycloneStance BARREL, mirrored). */
const THEIRS = unit({ x: 0.41, y: -0.73, z: 0.54 });
/** The furthest a heel comes up behind (radians). */
const HEEL = 0.85;
/** A leg is never pulled straight: near that, a knee snaps. */
const TAUT = 0.98;

const X = { x: 1, y: 0, z: 0 };
const Y = { x: 0, y: 1, z: 0 };
const Z = { x: 0, y: 0, z: 1 };
const NONE: Quat = { x: 0, y: 0, z: 0, w: 1 };
const flip = (v: Vec3, side: Side): Vec3 => (side === 'L' ? v : { ...v, x: -v.x });
const least = (a: Vec3, b: Vec3): Quat => {
	const c = cross(a, b);
	return length(c) < 1e-6 ? NONE : carry(a, unit(c), b, unit(c));
};

export interface RiderPose {
	/** What the player's armour would be doing. */
	readonly stance?: Partial<StancePose>;
	/** Where its feet are, from where they stand. */
	readonly feet?: Readonly<Record<Side, FootPlace>>;
	/** Its weight over its left foot (m), and down (m). */
	readonly side?: number;
	readonly dip?: number;
	/** Its head, and its chest under it, to its left; its head down (radians). */
	readonly look?: number;
	readonly twist?: number;
	readonly nod?: number;
	/** Its left hand up: 0 .. 1; and how far the hand has gone out (radians). */
	readonly wave?: number;
	readonly wag?: number;
	/** What it fires thrown back, and the light at the muzzle: 0 .. 1. */
	readonly kick?: number;
	readonly flash?: number;
	/** Where the act has taken it: m ahead of where it began, and radians to its left. */
	readonly ahead: number;
	readonly turned: number;
}

/** Its hips and what hangs on them that this works out for itself. */
interface Leg {
	readonly hip: Vec3;
	readonly thigh: Vec3;
	readonly shin: Vec3;
	/** Where its ankle stands, in the model's frame. */
	readonly ankle: Vec3;
}
export interface RiderRig {
	readonly build: RiderBuild;
	/** How high its hips are as it stands (m). */
	readonly stands: number;
	readonly stance: Stance;
	readonly legs: Readonly<Record<Side, Leg>>;
	readonly at: ReadonlyMap<RiderJoint, Vec3>;
}

/** A leg from hips held `hips` to an ankle held `foot`: each joint's turn in the one over it, and how far short it falls (m). */
function reach({ toe: TOE }: RiderBuild, side: Side, leg: Leg, hips: JointAt, foot: JointAt) {
	const from = add(hips.at, rotateVector(hips.turn, leg.hip));
	const [la, lb] = [length(leg.thigh), length(leg.shin)];
	const most = (la + lb) * TAUT;
	const toe = rotateVector(foot.turn, flip(TOE, side));
	const edge = rotateVector(
		foot.turn,
		flip({ x: Math.cos(TOE.splay), y: 0, z: -Math.sin(TOE.splay) }, side)
	);
	const axis = side === 'L' ? edge : scale(edge, -1);
	// Too far behind: up on its toes until it reaches.
	const tipped = (by: number): JointAt => {
		const turn = turnAbout(axis, by);
		return {
			at: add(foot.at, sub(toe, rotateVector(turn, toe))),
			turn: multiply(turn, foot.turn)
		};
	};
	const far = (by: number) => length(sub(tipped(by).at, from));
	let up = 0;
	if (far(0) > most) {
		let [low, high] = [0, HEEL];
		for (let n = 0; n < 12; n++) {
			const mid = (low + high) / 2;
			if (far(mid) > most) low = mid;
			else high = mid;
		}
		up = high;
	}
	const ankle = tipped(up);
	const line = sub(ankle.at, from);
	const span = Math.min(length(line), most);
	const way = unit(line);
	// The knee goes the way the body faces, and out over the foot.
	const front = rotateVector(hips.turn, flip({ x: 0.22, y: 0, z: 1 }, side));
	const pole = unit(sub(front, scale(way, dot(front, way))));
	const along = (la * la - lb * lb + span * span) / (2 * span);
	const knee = add(scale(way, along), scale(pole, Math.sqrt(Math.max(0, la * la - along * along))));
	const shin = sub(scale(way, span), knee);
	// The knee's pin, square to the leg's plane, stays the pin.
	const pin = unit(cross(pole, way));
	const held = (bone: Vec3, now: Vec3): Quat => {
		const own = unit(bone);
		const across = unit(sub(X, scale(own, dot(X, own))));
		return carry(own, across, unit(now), scale(pin, -Math.sign(dot(pin, X)) * -1));
	};
	const [upper, lower] = [held(leg.thigh, knee), held(leg.shin, shin)];
	const bent = multiply(back(upper), lower);
	return {
		upper: multiply(back(hips.turn), upper),
		lower: bent,
		// Not as far as the shin, as a kneecap does.
		cap: slerp(NONE, back(bent), 0.4),
		foot: multiply(back(lower), ankle.turn),
		short: Math.max(0, length(line) - most)
	};
}

/** What `strike` needs of a model, read off it as it stands in its file. */
export function createRiderRig(
	model: Pick<ArmouredRiderModel, 'stands'>,
	build = RIDER,
	arms?: StanceArms
): RiderRig {
	const places = new Map<RiderJoint, Vec3>();
	for (const j of RIDER_JOINTS) {
		const { x, y, z } = model.stands(j).at;
		places.set(j, { x, y, z });
	}
	const place = (j: RiderJoint) => places.get(j)!;
	const legs = Object.fromEntries(
		SIDES.map((side) => {
			const [thigh, knee, ankle] = (['upper_leg', 'lower_leg', 'foot'] as const).map((n) =>
				place(`${n}_${side}`)
			) as [Vec3, Vec3, Vec3];
			return [
				side,
				{
					hip: sub(thigh, place('hips')),
					thigh: sub(knee, thigh),
					shin: sub(ankle, knee),
					ankle: add(ankle, flip({ x: build.out, y: 0, z: build.fore }, side))
				}
			];
		})
	) as Record<Side, Leg>;
	const hips = { at: add(place('hips'), { x: 0, y: -build.down, z: 0 }), turn: NONE };
	const turns = new Map<string, Quat>();
	for (const side of SIDES) {
		const leg = reach(build, side, legs[side], hips, { at: legs[side].ankle, turn: NONE });
		turns.set(`upper_leg_${side}`, leg.upper);
		turns.set(`lower_leg_${side}`, leg.lower);
		turns.set(`foot_${side}`, leg.foot);
		turns.set(`lower_arm_${side}`, least(flip(build.barrel, side), flip(THEIRS, side)));
	}
	const over = (j: RiderJoint): RiderJoint | null => {
		if (j === 'hips') return null;
		const chain = ['hips', 'spine', 'chest', 'neck', 'head'];
		if (chain.includes(j)) return chain[chain.indexOf(j) - 1] as RiderJoint;
		const [limb, side] = [j.slice(0, -2), j.slice(-2)];
		const up: Record<string, string> = {
			upper_arm: 'chest',
			lower_arm: `upper_arm${side}`,
			hand: `lower_arm${side}`,
			upper_leg: 'hips',
			lower_leg: `upper_leg${side}`,
			foot: `lower_leg${side}`
		};
		return up[limb] as RiderJoint;
	};
	const joints: StanceJoint[] = RIDER_JOINTS.filter((j) => !j.startsWith('kneecap')).map((j) => {
		const parent = over(j);
		return {
			name: j,
			parent,
			at: parent ? sub(place(j), place(parent)) : hips.at,
			turn: turns.get(j) ?? NONE
		};
	});
	const stance = cycloneStance(joints, arms);
	if (!stance) throw new Error('The armoured rider has not every joint the armour’s stance needs');
	const stands = stance.place('hips', STANDING).y;
	return {
		build,
		stands,
		stance,
		legs,
		at: new Map(joints.map((j) => [j.name as RiderJoint, j.at]))
	};
}

const babylon = ({ x, y, z, w }: Quat): Quaternion => new Q(x, y, z, w);

/** Stands `model` in `pose`; says how far short a foot fell of its mark (m), which should be nothing. */
export function strike(model: ArmouredRiderModel, pose: RiderPose, rig: RiderRig): number {
	const { build } = rig;
	const { barrel } = build;
	const all = new Map(rig.stance.at({ ...STANDING, ...pose.stance }));
	if (build.fires === 'left' && pose.stance?.launch) {
		// Only the arm with the gun comes up.
		const low = rig.stance.at({ ...STANDING, ...pose.stance, launch: 0 });
		for (const j of ['upper_arm_R', 'lower_arm_R', 'hand_R'] as const) all.set(j, low.get(j)!);
	}
	const turned = (j: RiderJoint, by: Quat) => {
		const { at, turn } = all.get(j)!;
		all.set(j, { at, turn: multiply(turn, by) });
	};
	const hipsAt = all.get('hips')!;
	// As it stands, and what is left of how far below that he would be.
	const down = rig.stands - hipsAt.at.y + (pose.dip ?? 0);
	const hips = {
		at: { x: hipsAt.at.x + (pose.side ?? 0), y: rig.stands - down * build.give, z: hipsAt.at.z },
		// The hip it stands on goes up.
		turn: multiply(turnAbout(Z, (pose.side ?? 0) * 1.1), hipsAt.turn)
	};
	all.set('hips', hips);
	turned('chest', multiply(turnAbout(Y, pose.twist ?? 0), turnAbout(Z, -(pose.side ?? 0) * 1.5)));
	turned(
		'head',
		multiply(turnAbout(Y, (pose.look ?? 0) - (pose.twist ?? 0)), turnAbout(X, pose.nod ?? 0))
	);
	for (const side of SIDES) {
		const { at, turn } = all.get(`upper_arm_${side}`)!;
		const out = turnAbout(Z, side === 'L' ? build.arms : -build.arms);
		all.set(`upper_arm_${side}`, { at, turn: multiply(out, turn) });
	}
	const wave = pose.wave ?? 0;
	if (wave > 0) {
		// The elbow out and forward, the forearm up beside the head, the palm rocking.
		const elbow = least(unit(rig.at.get('lower_arm_L')!), unit({ x: 0.72, y: -0.42, z: 0.55 }));
		const up = unit({ x: 0.3 + (pose.wag ?? 0), y: 0.9, z: 0.3 });
		const upper = all.get('upper_arm_L')!;
		const lower = all.get('lower_arm_L')!;
		const front = carry(unit(cross(barrel, X)), X, unit(cross(up, X)), X);
		const fore = multiply(least(rotateVector(front, barrel), up), front);
		all.set('upper_arm_L', { at: upper.at, turn: slerp(upper.turn, elbow, wave) });
		all.set('lower_arm_L', {
			at: lower.at,
			turn: slerp(lower.turn, multiply(back(elbow), fore), wave)
		});
	}
	let short = 0;
	for (const side of SIDES) {
		const leg = rig.legs[side];
		const { x = 0, z = 0, up = 0, yaw = 0, hang = 0 } = pose.feet?.[side] ?? {};
		const facing = turnAbout(Y, yaw);
		const foot = reach(build, side, leg, hips, {
			at: add(rotateVector(facing, leg.ankle), { x, y: up, z }),
			turn: multiply(facing, turnAbout(X, hang))
		});
		short = Math.max(short, foot.short);
		model.set(`upper_leg_${side}`, babylon(foot.upper));
		model.set(`lower_leg_${side}`, babylon(foot.lower));
		model.set(`kneecap_${side}`, babylon(foot.cap));
		model.set(`foot_${side}`, babylon(foot.foot));
		const arm = all.get(`lower_arm_${side}`)!;
		const still = { launchers: null, gun: 'L', left: 'R' }[build.fires];
		const kick = side === still ? 0 : build.kick * (pose.kick ?? 0);
		const thrown = rotateVector(arm.turn, scale(flip(barrel, side), -kick));
		model.slide(`lower_arm_${side}`, new Vector3(thrown.x, thrown.y, thrown.z));
	}
	for (const [j, { turn }] of all)
		if (!/_leg_|foot/.test(j)) model.set(j as RiderJoint, babylon(turn));
	const rest = model.stands('hips').at;
	model.shift(hips.at.x - rest.x, hips.at.y - rest.y, hips.at.z - rest.z);
	model.glow('flash', pose.flash ?? 0);
	return short;
}

// ---- the acts ----
/** Each act and how long it lasts (s), in the order the show plays them. */
export const actsOf = ({ walk, run }: RiderBuild) =>
	({
		stand: 3.7,
		look: 4.4,
		walk: walk.seconds,
		nod: 1.6,
		wave: 3,
		fire: 3.6,
		hit: 1.4,
		turn: 3,
		run: run.seconds,
		home: 3
	}) as const;
export const ACTS = actsOf(RIDER);
export type RiderAct = keyof typeof ACTS;
export const RIDER_ACTS = Object.keys(ACTS) as RiderAct[];

/** Going along: the feet, and what the armour's body makes of it. `stride` counts footfalls as cycloneStance does: its left at 0. */
function going(
	gait: Gait,
	k: number,
	seconds: number,
	jog: number,
	facing: number
): Pick<RiderPose, 'feet' | 'stance' | 'ahead' | 'turned'> {
	const now = gait.go(k);
	const e = 1e-3;
	const [a, b] = [gait.go(Math.max(0, k - e)), gait.go(Math.min(1, k + e))];
	const speed =
		((b.ahead - a.ahead) * facing) / ((Math.min(1, k + e) - Math.max(0, k - e)) * seconds);
	return {
		feet: feetOf(gait, k),
		stance: {
			stride: k * (gait.steps + 1) + 1,
			pace: Math.abs(gait.go(1).ahead - gait.go(0).ahead) / gait.steps || 1,
			ahead: Math.max(0, speed),
			jog,
			lean: { ahead: 0.14 * Math.min(1, Math.max(0, speed) / jog), right: 0 },
			// Its launchers carried a little higher, or a swing would take one into its back.
			launch: 0.3 * smooth(speed)
		},
		...now
	};
}

/** The pose `k` (0 to 1) of the way through `act`. */
export function poseAt(act: RiderAct, k: number, build = RIDER): RiderPose {
	const { walk, run, turn, far: FAR } = build;
	const s = k * actsOf(build)[act];
	switch (act) {
		case 'stand': {
			// Its weight from one foot to the other and back.
			const side = 0.045 * Math.sin(2 * Math.PI * k);
			return { side, dip: 0.012 * (1 - Math.cos(4 * Math.PI * k)), ahead: 0, turned: 0 };
		}
		case 'look': {
			const look = 0.95 * held(k, 0.04, 0.46, 0.15) - 0.85 * held(k, 0.46, 0.98, 0.17);
			return { look, twist: look * 0.35, side: look * 0.02, ahead: 0, turned: 0 };
		}
		case 'walk':
			return going(
				{ ...walk, go: (t) => ({ ahead: FAR * pace(t, walk.ease), turned: 0 }) },
				k,
				walk.seconds,
				7,
				1
			);
		case 'nod': {
			const nod = 0.38 * Math.sin(Math.PI * step(k, 0.1, 0.9) * 2) ** 2;
			return { nod, ahead: FAR, turned: 0 };
		}
		case 'wave': {
			const wave = held(k, 0.02, 0.98, 0.24);
			const wag = 0.32 * Math.sin((k - 0.26) * 6 * Math.PI) * held(k, 0.26, 0.76, 0.06);
			return { wave, wag, look: 0.12 * wave, ahead: FAR, turned: 0 };
		}
		case 'fire': {
			const up = held(k, 0.02, 0.98, 0.2);
			const back = (at: number) => (s < at ? 0 : Math.max(0, 1 - (s - at) / 0.45) ** 2);
			const lit = build.shots.some((at) => s >= at && s <= at + 0.12);
			const kick = Math.max(...build.shots.map(back));
			return {
				stance: build.fires === 'gun' ? { aim: up } : { launch: up },
				kick,
				flash: lit ? 1 : 0,
				dip: 0.03 * up + 0.02 * kick,
				ahead: FAR,
				turned: 0
			};
		}
		case 'hit': {
			// Back in a tenth of a second, and slowly up again.
			const hurt = step(k, 0, 0.07) * (1 - step(k, 0.07, 1));
			return {
				stance: { hurt },
				side: 0.03 * hurt,
				look: 0.3 * hurt,
				dip: 0.05 * hurt,
				ahead: FAR,
				turned: 0
			};
		}
		case 'turn':
		case 'home': {
			const from = act === 'turn' ? 0 : Math.PI;
			const ahead = act === 'turn' ? FAR : 0;
			const go = (t: number) => ({ ahead, turned: from + Math.PI * pace(t, 0.18) });
			// It looks the way it is going before the rest of it comes round.
			const look = 0.55 * held(k, 0, 0.92, 0.3);
			return {
				feet: feetOf({ ...turn, go }, k),
				look,
				twist: look * 0.4,
				side: 0.03 * Math.sin(Math.PI * k * (turn.steps + 1)) * held(k, 0, 1, 0.1),
				...go(k)
			};
		}
		case 'run':
			return going(
				{ ...run, go: (t) => ({ ahead: FAR * (1 - pace(t, run.ease)), turned: Math.PI }) },
				k,
				run.seconds,
				3.2,
				-1
			);
	}
}
