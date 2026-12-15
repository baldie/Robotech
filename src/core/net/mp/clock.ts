/**
 * A clock that moves only when told (#1556, spec section 11): the harness's
 * time. No real time anywhere in a multiplayer test, so a 10,000-tick lossy
 * session runs in the edit loop and runs the same every time.
 */
export interface ManualClock {
	/** Milliseconds since the clock began. */
	readonly now: number;
	/** Runs `fn` when the clock reaches `time` (at once on the next advance, if it is past). */
	at(time: number, fn: () => void): void;
	/**
	 * Moves the clock on `ms`, running each timer due on the way at its own
	 * time, earliest first (ties in the order they were set), including timers
	 * those timers set inside the window.
	 */
	advance(ms: number): void;
}

export function createManualClock(): ManualClock {
	// Stub (#1556, test first): never moves, never runs a timer.
	return { now: 0, at() {}, advance() {} };
}
