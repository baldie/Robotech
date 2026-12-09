/**
 * The missiles' sounds (#221), engine-free. The lock tone is synthesised:
 * slow low pips while the lock builds, quick high ones once it is made, the
 * way a fighter's seeker growls and then sings. The launch is the bank's
 * whoosh (#228) slowed and stacked into a rushing hiss, as the stray salvo
 * (#262) does, but centred and at once: the swarm leaves from under the
 * player's own wings. Each missile that bursts is David's film explosion
 * (#310), small and quick (core/audio/film `missileBurst`).
 *
 * Taste call (taste:audio): every number here is a guess, cheap to change.
 */

/** The seeker's pips: while the lock builds, and once it is made. */
export const LOCK_TONE = {
	seeking: { hz: 820, everyMs: 230, lengthMs: 50, gain: 0.05 },
	locked: { hz: 1320, everyMs: 95, lengthMs: 55, gain: 0.06 },
	/** The oscillator's shape: soft, not a buzzer. */
	wave: 'triangle' as OscillatorType
} as const;

/** The launch: the whoosh at these rates, starting this many seconds after the press, at this gain. */
export const LAUNCH_LAYERS = [
	{ rate: 0.8, at: 0 },
	{ rate: 0.56, at: 0.05 },
	{ rate: 0.42, at: 0.16 }
] as const;
export const LAUNCH_GAIN = 0.75;

/** Bursts closer together than this (ms) share one sound: many hits, not a wall of noise. */
export const BURST_GAP_MS = 70;
/** Each burst plays the film clip sped up, between these rates: small, quick pops. */
export const BURST_RATES = [1.35, 1.75] as const;

export type LockToneState = 'off' | 'seeking' | 'locked';

export interface PipClock {
	readonly state: LockToneState;
	/** Ms until the next pip. */
	readonly waitMs: number;
}

export const createPipClock = (): PipClock => ({ state: 'off', waitMs: 0 });

/**
 * One frame of the seeker: whether a pip starts this frame. A change of
 * state pips at once, so the lock is heard the moment it is made.
 */
export function stepPips(
	clock: PipClock,
	state: LockToneState,
	dtMs: number
): { clock: PipClock; pip: boolean } {
	if (state === 'off')
		return { clock: clock.state === 'off' ? clock : createPipClock(), pip: false };
	const every = LOCK_TONE[state].everyMs;
	if (clock.state !== state) return { clock: { state, waitMs: every }, pip: true };
	const waitMs = clock.waitMs - dtMs;
	if (waitMs > 0) return { clock: { state, waitMs }, pip: false };
	return { clock: { state, waitMs: waitMs + every }, pip: true };
}
