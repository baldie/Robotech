// How one of the Invid gestures while the Regis speaks through it (#3916): how far into it
// a body is, and which arm has the beat. Each view (./soldierMoves, ./scoutMoves,
// ./shockTrooperLive, ./enforcerLive) moves its own arms by it. Who she is in and for how
// long is core's (core/earth/regis). Every number is a guess (taste: pacing), not yet
// seen by David.
import type { RegisLine } from '../../core/earth/regis';

export const GESTURE = {
	/** Into it, and out of it so that it is over with the words (ms). */
	easeMs: 450,
	/** One arm and then the other (ms). */
	beatMs: 2200
} as const;

/** How far into her gestures a body is (0 to 1), and how long she has spoken (ms): eased here, never read by the rules. */
export interface Says {
	k: number;
	ms: number;
}
export const saysNothing = (): Says => ({ k: 0, ms: 0 });

/** The line she speaks through `id`; null: none, or it is all but over. */
export const saidBy = (line: RegisLine | null | undefined, id: number): RegisLine | null =>
	line?.who === id && line.lastsMs - line.ms > GESTURE.easeMs ? line : null;

/** `says` `ms` on, the body of Invid `id`. */
export function followSays(
	says: Says,
	line: RegisLine | null | undefined,
	id: number,
	ms: number
): void {
	const on = saidBy(line, id);
	if (line?.who === id) says.ms = line.ms;
	const by = ms / GESTURE.easeMs;
	says.k = on ? Math.min(1, says.k + by) : Math.max(0, says.k - by);
}

/** How far each arm is out as she speaks, 0 to 1: one, then the other. */
export function armsOf({ k, ms }: Says): { readonly L: number; readonly R: number } {
	const soft = k * k * (3 - 2 * k);
	const wave = Math.sin((ms / GESTURE.beatMs) * Math.PI);
	const out = (v: number) => soft * (0.25 + 0.75 * Math.max(0, v) ** 1.5);
	return { L: out(wave), R: out(-wave) };
}
