import { expect } from 'vitest';
import type { WorldBytes } from './worldBytes';

/**
 * A stepped world's byte budgets (#2433; multiplayer spec section 11 rule 6),
 * by how many players it holds: the first measurement plus 10%, JSON on the
 * wire. Loosen one only in a PR that says why. The goal by phase 8 is 10 KB/s
 * down and 3 KB/s up per client at 8.
 */
export const BUDGET: Readonly<Record<2 | 8, Omit<WorldBytes, 'keyframes'>>> = {
	2: { down: 1, join: 1, up: 1 },
	8: { down: 1, join: 1, up: 1 }
};

export function expectInBudget(players: 2 | 8, bytes: WorldBytes) {
	for (const k of ['down', 'join', 'up'] as const) {
		expect(bytes[k], k).toBeGreaterThan(0);
		expect(bytes[k], k).toBeLessThanOrEqual(BUDGET[players][k]);
	}
	// Were every snapshot whole, `down` would be the join's twenty times over.
	expect(bytes.down).toBeLessThan(bytes.join * 20 * 0.6);
}
