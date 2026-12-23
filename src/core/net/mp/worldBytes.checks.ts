import { expect } from 'vitest';
import type { WorldBytes } from './worldBytes';

/**
 * A stepped world's byte budgets (#2433; multiplayer spec section 11 rule 6),
 * by how many players it holds: the first measurement plus 10%, JSON on the
 * wire. Loosen one only in a PR that says why. The goal by phase 8 is 10 KB/s
 * down and 3 KB/s up per client at 8.
 */
export const BUDGET: Readonly<Record<2 | 8, Omit<WorldBytes, 'keyframes'>>> = {
	/** Measured: 128,571 a second down, 10,842 to join, 27,408 a second up. */
	2: { down: 141_428, join: 11_926, up: 30_148 },
	/** Measured: 300,204 a second down, 19,987 to join, 27,420 a second up. */
	8: { down: 330_224, join: 21_985, up: 30_162 }
};

export function expectInBudget(players: 2 | 8, bytes: WorldBytes) {
	for (const k of ['down', 'join', 'up'] as const) {
		expect(bytes[k], k).toBeGreaterThan(0);
		expect(bytes[k], k).toBeLessThanOrEqual(BUDGET[players][k]);
	}
	// Whole only until a client's first word is back.
	expect(bytes.keyframes).toBeLessThanOrEqual(players * 2);
}
