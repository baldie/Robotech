/**
 * What a Battloid's arms are doing, as another player's page needs it to draw
 * them (#3006): stood idle, a car over its head, a throw just made. Read off
 * the mode; nothing steps by it. The poses themselves are render's (at ease)
 * and ./carThrow's (the hold and the throw). Engine-free.
 */
import type { Carry } from './carry';
import type { ModeState } from './mode';

/** The car in the hand: which, and how far along (`Carry`, less what only its own player's step reads). */
export type HeldCar = Pick<Carry, 'car' | 'ms' | 'from' | 'throwMs'>;

export interface ArmsSeen {
	/** Stood idle (`standsIdle`): the arms go to standing at ease (#2885). */
	readonly idle: boolean;
	/** Rounds its gun has fired: more of them bring the gun back out level. */
	readonly fired: number;
	readonly carry?: HeldCar;
	/** Ms since it let a car go: the follow-through. */
	readonly threw?: number;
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

/** The arms of `mode`; undefined for any but a Battloid stood up. */
export function armsSeen(_mode: ModeState | null, _fired: number): ArmsSeen | undefined {
	return undefined;
}
