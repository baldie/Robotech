/**
 * Scripted players for the multiplayer tests (#1556, spec section 11):
 * deterministic records and poses, so two runs of a session are the same.
 */
import { NET_VERSION, type InputRecord, type Press } from '../messages';
import type { InputIntent } from '../../input/intent';
import type { FootIntent } from '../../onfoot';
import type { Pose } from './messages';

export const HANDS: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };

/** A record at `tick`: empty hands unless told otherwise. */
export function record(
	tick: number,
	over: {
		presses?: readonly Press[];
		fire?: boolean;
		intent?: InputIntent;
		foot?: FootIntent | null;
	} = {}
): InputRecord {
	return {
		v: NET_VERSION,
		tick,
		presses: over.presses ?? [],
		stick: { intent: over.intent ?? HANDS, foot: over.foot ?? null },
		held: { fire: over.fire ?? false, transformDown: false, exitDown: false, look: 0, aim: null }
	};
}

/** Metres a second the scripted craft fly. */
export const SPEED = 120;

/** Player `i`'s craft at its tick `tick`: a straight line along z, 50 m apart, nose turned a little each. */
export function line(i: number, tick: number, speed = SPEED): Pose {
	const half = (i * 0.3) / 2;
	return {
		tick,
		body: 'craft',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x: i * 50,
		y: 100,
		z: (speed * tick) / 60,
		qx: 0,
		qy: Math.sin(half),
		qz: 0,
		qw: Math.cos(half)
	};
}

/** Every player flies its line and sends empty hands. */
export const flight = (i: number, tick: number) => ({ record: record(tick), pose: line(i, tick) });
