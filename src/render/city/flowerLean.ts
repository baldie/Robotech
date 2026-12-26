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
	/** This share of the way round: three on one stem still stand apart, not one on another. */
	round: 0.72,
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

/** Where patch `p` would lean to, for the `warm` bodies about: toward the nearest it feels. */
export function leanTo(p: Pick<Patch, 'x' | 'z'>, warm: readonly Lean[]): Lean {
	let to = UPRIGHT;
	let least: number = LEAN.reach;
	for (const { x, z } of warm) {
		const d = Math.hypot(x - p.x, z - p.z);
		if (d >= least || d < 1e-3) continue;
		least = d;
		to = { x: (x - p.x) / d, z: (z - p.z) / d };
	}
	return to;
}

/** This near where it is going, it is there. */
const THERE = 0.004;

/** `was` leant toward `to`, `ms` on. */
export function leant(was: Lean, to: Lean, ms: number): Lean {
	const [dx, dz] = [to.x - was.x, to.z - was.z];
	if (Math.hypot(dx, dz) < THERE) return to;
	const by = 1 - Math.exp(-ms / LEAN.easeMs);
	return { x: was.x + dx * by, z: was.z + dz * by };
}
