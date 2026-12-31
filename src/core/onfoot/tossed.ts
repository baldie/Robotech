/**
 * The pilot in something's hands (#4073): held up off the ground, dropped out of
 * it, or thrown, landing on their back or their stomach and getting up again.
 * What took hold of them says so on its own record (earth/trooperGrab); this is
 * the pilot's side of it, on theirs (`Pilot.tossed`), stepped by `stepPilot`.
 *
 * All through it the look is theirs and nothing else is. A throw flies as a jump
 * does, stopped by the walls, props, cars and foes a runner meets, and slides on
 * the ground as the rider off the Cyclone does (./pilot `SLIDE`).
 *
 * Which way up they land goes by which way they faced: thrown backward they come
 * down on their back, thrown forward on their stomach.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { add, length, scale, sub, type Vec3 } from '../math';
import type { FootIntent } from './pilot';

export const TOSSED = {
	/** Drawn to where they are held at this speed (m/s). */
	lift: 9,
	/** They lie there this long (ms), and take this long to get up. */
	lieMs: 1100,
	riseMs: 450
} as const;

export type Landed = 'back' | 'front';

export interface Tossed {
	/** `held`: in its hands. `dropped`: let go of, falling onto their feet. `thrown`: in the air. `down`: landed, till they are up. */
	readonly how: 'held' | 'dropped' | 'thrown' | 'down';
	/** Ms so far of `how`. */
	readonly ms: number;
	/** Held: where their soles are drawn to. */
	readonly at?: Vec3;
	/** Thrown: which side they land on. */
	readonly side?: Landed;
	/** The landing's harm is still to be done (earth/trooperGrab `landedHarm`). */
	readonly hurts?: true;
}

/** Which side they lie on now, or null: not down, or on the way up. */
export const lyingOn = (tossed: Tossed | undefined): Landed | null =>
	tossed?.how === 'down' && tossed.ms < TOSSED.lieMs ? (tossed.side ?? 'back') : null;

/** Whether they are off their feet in the air: held up, dropped or thrown, and on nothing. */
export const inAirOf = (tossed: Tossed | undefined): boolean => !!tossed && tossed.how !== 'down';

/** What of `intent` somebody tossed has: the look. Down, they stay low till they get up. */
export const tossedIntent = (intent: FootIntent, tossed: Tossed): FootIntent => ({
	forward: 0,
	right: 0,
	turn: intent.turn,
	tilt: intent.tilt,
	sprint: false,
	crouch: !!lyingOn(tossed)
});

/** What of a run's input is a press: nothing of theirs while they are tossed or rolling. */
type Presses = Partial<
	Record<
		| 'exit'
		| 'exitTap'
		| 'exitHeld'
		| 'fire'
		| 'transform'
		| 'hold'
		| 'battloid'
		| 'missile'
		| 'shoot'
		| 'drop',
		() => boolean
	>
>;

/**
 * `input` with every press read and none of them told, so nothing they press gets on a
 * bike or picks anything up, nor banks up for after. `tapOwed`: the last press's release
 * is still to come, and is nothing's either (#1564), given that it was `owed` before.
 */
export function pressless<T extends Presses & { readonly buy?: (item: never) => boolean }>(
	input: T,
	owed: boolean
): { readonly input: T; readonly pressed: boolean; readonly tapOwed: boolean } {
	const pressed = input.exit?.() ?? false;
	const tap = input.exitTap?.() ?? false;
	const held = input.exitHeld?.() ?? false;
	const nothing = (read?: () => boolean) => () => {
		read?.();
		return false;
	};
	return {
		pressed,
		tapOwed: (pressed || owed) && !tap && !held,
		input: {
			...input,
			exit: () => false,
			exitTap: () => false,
			exitHeld: () => false,
			fire: () => false,
			transform: nothing(input.transform),
			hold: nothing(input.hold),
			battloid: nothing(input.battloid),
			missile: nothing(input.missile),
			shoot: nothing(input.shoot),
			drop: nothing(input.drop),
			buy: (item: never) => {
				input.buy?.(item);
				return false;
			}
		}
	};
}

/** `position` drawn toward where they are held, a step of `dt` (s). */
export function drawnTo(position: Vec3, at: Vec3, dt: number): Vec3 {
	const way = sub(at, position);
	const far = length(way);
	const most = TOSSED.lift * dt;
	return far <= most ? at : add(position, scale(way, most / far));
}

/** `was` a step on, now that they stand on something or do not; undefined: they are their own again. */
export function tossedOn(was: Tossed, grounded: boolean, dtMs: number): Tossed | undefined {
	const ms = was.ms + dtMs;
	if (was.how === 'held') return { ...was, ms };
	if (was.how === 'down')
		return ms < TOSSED.lieMs + TOSSED.riseMs
			? { how: 'down', ms, side: was.side ?? 'back' }
			: undefined;
	if (!grounded) return { ...was, ms };
	if (was.how === 'dropped') return undefined;
	return { how: 'down', ms: 0, side: was.side ?? 'back', hurts: true };
}
