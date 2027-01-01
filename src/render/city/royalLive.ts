// How a Royal Command Battloid holds itself in a fight (#3432): hanging on its thrust and
// leaning into its flight, an arm out at whoever it sees, its cannon coming half up and
// sinking again while it waits, then level; both shields up; its pods thrown open; down on
// its feet, its knees taking it; and on its face where it was killed. Built of the poses of
// ./royalMoves, worked out from what core says it is doing. Every number is a guess (taste:
// pacing, silhouettes), not yet seen by David.
import { clamp, mix, step } from './jointedMoves';
import {
	arm,
	armMix,
	BRACE,
	drift,
	flying,
	GUARD,
	HALF,
	leaving,
	LEVEL,
	LIMP,
	POINT,
	poseAt,
	SUMMON,
	with_,
	type ArmPose,
	type RoyalPose
} from './royalMoves';
import { NO_REGARD, type Regard } from './regard';

export interface RoyalLiving {
	/** 0 on its feet to 1 hanging in the air, and how far it leans into its flight (0 to 1). */
	readonly air: number;
	readonly lean: number;
	/** How far into its turn it is banked, radians, its left side up above 0. */
	readonly bank: number;
	/** Seconds, for its breath and its drift. */
	readonly s: number;
	/** How far its knees are bent, 0 to 1. */
	readonly crouch: number;
	/** Each 0 to 1: the arm that points, the cannon half up, the cannon level, both shields, its pods. */
	readonly point: number;
	readonly waver: number;
	readonly aim: number;
	readonly guard: number;
	readonly pods: number;
	/** The kick of a shot, or of a missile leaving, 1 to 0; and the light in the cannon's mouth. */
	readonly kick: number;
	readonly lit: number;
	/** Just hurt, 1 to 0; badly hurt, 0 or 1; and how far it has fallen, 0 to 1. */
	readonly struck: number;
	readonly hurt: number;
	readonly fallen: number;
	/** The arm that points held up to call instead, 0 to 1; and, pointing, how far down from level the place is (radians) (#4060). */
	readonly call?: number;
	readonly down?: number;
	/** What its eye is on, and where the place it points at is. */
	readonly regard?: Regard;
	/** The Regis speaking through a black Battloid (#3916, #4360): how far each arm gestures. */
	readonly says?: { readonly L: number; readonly R: number };
}

/** Pointing, its chest goes round with its arm: this far for a place straight ahead, and no further than the other for one to its side (radians). */
const CHEST = { ahead: 0.2, most: 0.5 } as const;

/** Its arms drawn back as its pods open. */
const BACK: ArmPose = arm([0.22, 0, 0.16], [-0.5, 0, 0]);

export function liveAt(now: RoyalLiving): RoyalPose {
	const {
		air,
		lean,
		bank,
		s,
		crouch,
		guard,
		pods,
		struck,
		hurt,
		fallen,
		regard: g = NO_REGARD
	} = now;
	if (fallen > 0) return poseAt('down', fallen);
	const base = air < 1 ? leaving(air, crouch, air > 0 ? 1 : 0, s, 0) : flying(lean, s, 0);
	// Flat out its arms are swept back: what they do is done hanging, or on its feet.
	const free = 1 - step(lean, 0.25, 0.8);
	const [point, waver, aim] = [now.point * free, now.waver * free, now.aim * free];
	const call = (now.call ?? 0) * free;
	const up = guard * free;
	/** Its chest round toward the place, and its arm down to it. */
	const round = Math.max(-CHEST.most, Math.min(CHEST.most, g.arm ?? 0)) * point * (1 - aim);
	const down = now.down ?? 0;
	const at: ArmPose = down ? { ...POINT, arm: [POINT.arm[0] + down, 0, POINT.arm[2]] } : POINT;
	const kicks = now.kick * aim;
	const recoil: ArmPose = {
		...LEVEL,
		arm: [LEVEL.arm[0] + 0.2 * kicks, 0, LEVEL.arm[2]],
		fore: [LEVEL.fore[0] - 0.24 * kicks, 0, LEVEL.fore[2]]
	};
	const both = (a: ArmPose): ArmPose => {
		const way = armMix(armMix(a, BACK, pods * free), GUARD, up);
		const [back, roll, out] = way.arm;
		// Out round its chest on the way up.
		return { ...way, arm: [back, roll, out + 2.8 * up * (1 - up)] };
	};
	const left = armMix(armMix(base.arms.L, BRACE, aim * (1 - Math.max(point, call))), at, point);
	const raised = call ? armMix(left, SUMMON, call) : left;
	const right = armMix(armMix(base.arms.R, HALF, waver), recoil, aim);
	const says = now.says;
	const sayL = says ? armMix(raised, SUMMON, says.L * 0.6 * free) : raised;
	const sayR = says ? armMix(right, HALF, says.R * 0.6 * free) : right;
	const body = with_(
		with_(base.body, drift(s), step(air, 0.8, 1) * (1 - 0.7 * lean)),
		{
			up: -0.05 * kicks - 0.08 * struck,
			ahead: -0.12 * g.start + 0.1 * aim - 0.16 * kicks + 0.1 * pods * free - 0.3 * struck,
			pitch: 0.03 * aim - 0.04 * kicks + 0.5 * pods * free + 0.1 * up + 0.06 * hurt - 0.14 * struck,
			yaw: 0.16 * aim - CHEST.ahead * point * (1 - aim) + round + 0.12 * struck,
			roll: bank - 0.05 * hurt
		},
		1
	);
	const fails = hurt && Math.sin(s * 27) * Math.sin(s * 11) > 0.3 ? 0.5 : 0;
	return {
		...base,
		body,
		arms: {
			L: armMix(both(sayL), LIMP, 0.5 * hurt * (1 - Math.max(up, point, call))),
			R: both(sayR)
		},
		// Its eye stays on them.
		head: [
			base.head[0] + (0.1 * up - 0.42 * pods - 0.12 * struck - 0.1 * call - 0.12 * g.start) * free,
			base.head[1] +
				(0.2 * point * (1 - aim) - 0.16 * aim - 0.15 * struck + g.head - 0.6 * round) * free
		],
		pods,
		eye: clamp(mix(0.85, 1, Math.max(aim, point, call, air)) * (1 - fails) - 0.4 * struck),
		muzzle: Math.max(0.28 * waver, now.lit),
		rounds: pods > 0.02 ? 0.55 + 0.45 * now.kick : 0
	};
}
