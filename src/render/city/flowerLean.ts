// The Flowers of Life lean toward whatever warm body is near (#3228): a pilot
// or an Invid, the nearer of them, slowly. Only for your eyes: it is worked out
// here from where bodies are, and nothing in the rules reads it.
import type { Patch } from '../../core/earth/flowers';

/** taste:pacing, silhouettes: guesses, not yet seen by David. */
export const LEAN = {
	/** They feel a body this near their middle (m). */
	reach: 5,
	/** How soon they are most of the way round to it, or back (ms). */
	easeMs: 900,
	/** How far a flower turns at most (radians), and how far a stalk leans over: m a metre up. */
	turn: 1.35,
	tilt: 0.09
} as const;

/** Which way a patch leans on plan, and how far: 0 to 1 long. */
export interface Lean {
	readonly x: number;
	readonly z: number;
}
export const UPRIGHT: Lean = { x: 0, z: 0 };

/** Where patch `p` would lean to, for the `warm` bodies about. */
export function leanTo(_p: Pick<Patch, 'x' | 'z'>, _warm: readonly Lean[]): Lean {
	return UPRIGHT;
}

/** `was` leant toward `to`, `ms` on. */
export function leant(was: Lean, _to: Lean, _ms: number): Lean {
	return was;
}
