/**
 * What a Battloid's arms are doing, as another player's page needs it to draw
 * them (#3006): stood idle, a car over its head, a throw just made. Read off
 * the mode; nothing steps by it. The poses themselves are render's (at ease)
 * and ./carThrow's (the hold and the throw). Engine-free.
 */
import type { FlightState } from '../flight/model';
import { rotateVector, type Vec3 } from '../math';
import { CAR_THROW } from './carThrow';
import type { Carry } from './carry';
import { defaultGrappleTuning, gripHands } from './grapple';
import type { GuardianTuning, ModeState } from './mode';
import { defaultReachTuning, reachArm, reachLean } from './reach';

/** The car in the hand: which, and how far along (`Carry`, less what only its own player's step reads). */
export type HeldCar = Pick<Carry, 'car' | 'ms' | 'from' | 'throwMs'>;

/** A Battloid's left-hand reach (#701) or foe grapple (#2313, #2355) as another page draws it. */
export interface SeenReach {
	/** 0..1 how far the left hand is out (and the gun arm down). */
	readonly amount: number;
	/** Where in the world the left hand reaches to. */
	readonly target: Vec3;
	/** Metres the body leans forward along the nose (0 for a grapple). */
	readonly lean: number;
}

export interface ArmsSeen {
	/** Stood idle (`standsIdle`): the arms go to standing at ease (#2885). */
	readonly idle: boolean;
	/** Rounds its gun has fired: more of them bring the gun back out level, and drop brass (#3007). */
	readonly fired: number;
	readonly carry?: HeldCar;
	/** Ms since it let a car go: the follow-through. */
	readonly threw?: number;
	/** Left hand reaching into an opening (#701) or gripping a foe (#2313). */
	readonly reach?: SeenReach;
	/** Where its last round was going (#4077): both hands point the gun there while it fires. Absent: none fired yet. */
	readonly aim?: Vec3;
}

/** The walk (`ModeState.gait`, 0..1) below which it counts as stood still. A taste guess (silhouettes). */
export const IDLE_GAIT = 0.15;

/** Whether a Battloid stands idle (#2885): up on its feet, not walking, and nothing in its hands but the gun. */
export function standsIdle(mode: ModeState): boolean {
	return (
		mode.form === 'battloid' &&
		mode.stand >= 1 &&
		mode.grounded &&
		mode.gait < IDLE_GAIT &&
		!mode.crouch &&
		!mode.hop &&
		!mode.reach &&
		!mode.grip &&
		!mode.carry &&
		!mode.threw
	);
}

/** To a tenth of a millisecond: under 3 mm of the fastest the hand moves. */
const tenth = (ms: number) => Math.round(ms * 10) / 10;
/** To a millimetre, or a thousandth of a unit. */
const mm = (n: number) => Math.round(n * 1000) / 1000 || 0;
/** To a centimetre: a hair's turn of a gun that points at it. */
const cm = (n: number) => Math.round(n * 100) / 100 || 0;

/**
 * The left hand's reach into an opening (#701) or onto a grappled foe (#2313,
 * #2355) as another player's page draws it (#3646); undefined for neither.
 */
export function reachSeen(
	mode: ModeState | null,
	craft: FlightState,
	foeAt: Vec3 | null,
	tuning?: Pick<GuardianTuning, 'grapple' | 'reach'>
): SeenReach | undefined {
	if (!mode || mode.stand < 1) return undefined;
	if (mode.grip && foeAt) {
		const amount = mm(gripHands(mode.grip, tuning?.grapple ?? defaultGrappleTuning));
		return {
			amount,
			target: { x: mm(foeAt.x), y: mm(foeAt.y), z: mm(foeAt.z) },
			lean: 0
		};
	}
	if (mode.reach) {
		const rt = tuning?.reach ?? defaultReachTuning;
		const amount = mm(reachArm(mode.reach, rt));
		const forward = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
		const lean = mm(reachLean(mode.reach, craft.position, forward, rt));
		const h = mode.reach.target.hand;
		return {
			amount,
			target: { x: mm(h.x), y: mm(h.y), z: mm(h.z) },
			lean
		};
	}
	return undefined;
}

/**
 * The arms of `mode`, whose gun has `fired` so many rounds; undefined for a
 * Fighter. A Guardian's, or a Battloid's not yet stood up, say only the rounds,
 * for the brass they drop (#3007). A car that is up says no more of its lift: held, it
 * costs the wire nothing new.
 */
export function armsSeen(
	mode: ModeState | null,
	fired: number,
	reach?: SeenReach,
	/** Where the last of them was going (#4077, `GunState.last`). */
	aim?: Vec3
): ArmsSeen | undefined {
	if (!mode || (mode.form === 'fighter' && mode.stand < 1)) return undefined;
	if (mode.stand < 1) return { idle: false, fired };
	const { carry, threw } = mode;
	const said = {
		idle: standsIdle(mode),
		fired,
		...(reach ? { reach } : {}),
		...(aim ? { aim: { x: cm(aim.x), y: cm(aim.y), z: cm(aim.z) } } : {})
	};
	if (carry) {
		const { car, ms, from, throwMs } = carry;
		const rising = ms < CAR_THROW.liftMs;
		return {
			...said,
			carry: {
				car,
				ms: rising ? tenth(ms) : CAR_THROW.liftMs,
				...(rising && from ? { from } : {}),
				...(throwMs === undefined ? {} : { throwMs: tenth(throwMs) })
			}
		};
	}
	return threw ? { ...said, threw: tenth(threw.ms) } : said;
}
