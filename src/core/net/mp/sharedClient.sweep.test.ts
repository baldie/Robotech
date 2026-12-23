import { describe, expect, it } from 'vitest';
import { wander } from '../predict.checks';
import { createSharedRoom } from './sharedRoom.checks';

describe('a long shared world (#2434; multiplayer spec section 10, phase 4b)', () => {
	it('10,000 ticks on one engine: not one hash differs, and not one snapshot is off', () => {
		const h = createSharedRoom({
			script: wander,
			pipe: { delay: 50 },
			world: { hashEvery: 60 }
		});
		h.run(10_000);
		for (const p of h.pages) {
			expect(p.client.drift!.hashes).toBeGreaterThan(160);
			expect(p.client.drift!.hashMisses).toBe(0);
			expect(p.client.drift!.desyncs).toBe(0);
			expect(p.wrong).toBe(0);
		}
	}, 120_000);
});
