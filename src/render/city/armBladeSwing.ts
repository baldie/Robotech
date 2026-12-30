// How the arm blade's swing goes (#3817): the right arm from out on its side round the front
// to its left, high to low, in one stroke of core's `ARM_BLADE.swingMs`, then back to
// where it was. Plain maths in the model's own frame (glTF: the front +z, the left +x).
//
// Every number is a guess (Taste.md), not yet seen by David.
import { ARM_BLADE } from '../../core/drive/armBlade';
import { clamp, smoothstep, type Vec3 } from '../../core/math';

export const SWING = {
	/** The way the blade points as it starts and ends (radians to its left of ahead), and how far up at each (m a metre out). */
	from: -1.75,
	to: 1,
	high: 0.75,
	low: -0.4,
	/** Ms the arm takes to come up to where it starts, and to go back down from where it ends. */
	upMs: 34,
	backMs: 200
} as const;

const NO_SWING = { held: 0, yaw: 0 } as const;

/** `ms` into it: how much of the arm it has (0..1), and which way the blade points. */
export function swingAt(ms: number | undefined): { readonly held: number; readonly yaw: number } {
	if (ms === undefined) return NO_SWING;
	// Quickest at the start: what it cuts is already down.
	const k = 1 - (1 - clamp(ms / ARM_BLADE.swingMs, 0, 1)) ** 2;
	const back = smoothstep(ARM_BLADE.swingMs, ARM_BLADE.swingMs + SWING.backMs, ms);
	// Up already on the step it cuts, so what it cuts is not down before it moves.
	const up = clamp(0.5 + ms / SWING.upMs / 2, 0, 1);
	return { held: up * (1 - back), yaw: SWING.from + (SWING.to - SWING.from) * k };
}

/** Unit, `yaw` to the left of ahead, `down` lower than the blade is there. */
export function swingWay(yaw: number, down = 0): Vec3 {
	const k = clamp((yaw - SWING.from) / (SWING.to - SWING.from), 0, 1);
	const y = SWING.high + (SWING.low - SWING.high) * k - down;
	const n = Math.hypot(1, y);
	return { x: Math.sin(yaw) / n, y: y / n, z: Math.cos(yaw) / n };
}
