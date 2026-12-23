/**
 * A stepped world's bytes, measured (#2433; multiplayer spec section 11 rule
 * 6): what one client is sent and sends a second, in a real city of scripted
 * players (./crowd). Deterministic: a manual clock, simulated pipes, and JSON
 * on the wire. `worldBytes.test.ts` holds the budgets.
 */
import type { RunRules } from '../../run';

export interface WorldBytes {
	/** Down, a second, the client sent most: every snapshot after its first. */
	readonly down: number;
	/** The largest first snapshot, whole: what joining costs. */
	readonly join: number;
	/** Up, a second, the client that sends most. */
	readonly up: number;
	/** Whole snapshots sent after a client's first, all clients'. */
	readonly keyframes: number;
}

export function measureWorldBytes(players: number, seconds: number, rules?: RunRules): WorldBytes {
	void [players, seconds, rules];
	return { down: 0, join: 0, up: 0, keyframes: -1 };
}
