import { describe, expect, it } from 'vitest';
import { goldenHash, handsOf, rulesOf, SCRIPTS, type Script } from '../golden.checks';
import { createWorldHarness } from './mp/worldHarness';
import { isDesync, near, ownOf, poseError } from './own';
import { flyer, OPEN_AIR, wander } from './predict.checks';
import { predicted } from './predictGolden.checks';
import { createLocalServer } from './server';
import { createLoopback, createNetClient } from './transport';

/**
 * The prediction at length (#2432): every golden script, its answers on time
 * and late, and clients that never differ from the server over 10,000 ticks.
 * `predict.test.ts` and `predictGolden.test.ts` hold the short cases.
 */
const TICKS = 600;

/** The run `script` leaves on single player's own server, whose client waits. */
function waited(script: Script) {
	const server = createLocalServer();
	const client = createNetClient(createLoopback(server));
	const rules = rulesOf(script);
	let run = client.start(script.start, rules);
	const device = handsOf(script, () => run);
	for (let t = 1; t <= TICKS; t++) {
		device.beat(t);
		run = client.step(run, device.input, rules).run;
	}
	return server.run!;
}

describe('every golden script predicted is its single-player self (#2432)', () => {
	it.each(SCRIPTS.map((s) => [s.name, s] as const))('%s', { timeout: 120_000 }, (_, script) => {
		const { run, truth, drift } = predicted(script, TICKS);
		// Hands that steer at a foe steer at the one drawn, a step behind: their run is their own.
		if (!script.player.home) expect(goldenHash(truth)).toBe(goldenHash(waited(script)));
		// The page's last step is a prediction: its player is where the server will say, the foes not moved yet.
		expect(isDesync(poseError(run, truth))).toBe(false);
		expect(drift.desyncs).toBe(0);
	});
});

describe('every golden script, the answers three steps late (#2432)', () => {
	it.each(SCRIPTS.map((s) => [s.name, s] as const))('%s', { timeout: 120_000 }, (_, script) => {
		const { run, truth, drift } = predicted(script, TICKS, 3);
		expect(near(ownOf(run), ownOf(truth))).toBe(true);
		expect(drift.desyncs).toBe(0);
		// Only what a page could not know: were it one its views leave out, it would be every tick.
		expect(drift.corrections).toBeLessThan(10);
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
