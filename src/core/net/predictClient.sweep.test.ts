import { describe, expect, it } from 'vitest';
import { goldenHash, SCRIPTS } from '../golden.checks';
import { createWorldHarness } from './mp/worldHarness';
import { isDesync, near, ownOf, poseError } from './own';
import { flyer, OPEN_AIR, wander } from './predict.checks';
import { overLoopback, overWorker, sameAsWaiting } from './predictClient.checks';

/**
 * The client that does not wait, at length (#2432): every golden script across
 * the Worker's channel is the loopback's, and two clients never differ from the
 * server over 10,000 ticks. `predictClient.test.ts` and `predict.test.ts` hold
 * the short cases.
 */
const TICKS = 600;

describe('every golden script on the Worker is its loopback self (#2432)', () => {
	it.each(SCRIPTS.map((s) => [s.name, s] as const))('%s', { timeout: 120_000 }, (_, script) => {
		const { server, client, run } = overWorker(script, TICKS);
		// Hands that steer at a foe steer at the one drawn, a step behind: their run is their own.
		if (!script.player.home) {
			const loop = overLoopback(script, TICKS, true);
			expect(goldenHash(server.run!)).toBe(goldenHash(loop.server.run!));
		}
		// The page's last step is a prediction: its player is where the server will say, the foes not moved yet.
		expect(isDesync(poseError(run, server.run!))).toBe(false);
		expect(client.drift?.desyncs).toBe(0);
	});
});

describe('every golden script, the answers three steps late (#2432)', () => {
	it.each(SCRIPTS.map((s) => [s.name, s] as const))('%s', { timeout: 120_000 }, (_, script) => {
		const { server, client, run } = overWorker(script, TICKS, 3);
		expect(near(ownOf(run), ownOf(server.run!))).toBe(true);
		expect(client.drift?.desyncs).toBe(0);
		// Only what a page could not know: were it one its views leave out, it would be every tick.
		expect(client.drift?.corrections).toBeLessThan(10);
	});
});

describe('the exact desync count (#2432, multiplayer spec section 10)', () => {
	it.each<['host' | 'client', number]>([
		['host', 2],
		['client', 1]
	])('clocked by the %s: none in 10,000 ticks', { timeout: 120_000 }, (clock, players) => {
		const h = createWorldHarness({
			starts: Array.from({ length: players }, (_, i) => flyer(i)),
			rules: OPEN_AIR,
			clock,
			hashEvery: 60,
			script: wander
		});
		h.run(10_000);
		for (const c of h.clients) {
			expect(c.drift.hashes).toBeGreaterThan(160);
			expect(c.drift.hashMisses).toBe(0);
		}
	});
});

describe('over the loopback the client that does not wait is the one that does (#2432)', () => {
	it('driving: the same views, the same things heard', () => {
		sameAsWaiting('driving');
	});
});
