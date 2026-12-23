import { describe, expect, it } from 'vitest';
import { flyer, OPEN_AIR, PIPES, wander } from '../predict.checks';
import { createWorldHarness, type WorldHarnessOptions } from './worldHarness';

/**
 * The stepped world's snapshots over real pipes (#2433; multiplayer spec
 * section 4.5): deltas against the acknowledged one, JSON on the wire, lost,
 * late, doubled and overtaken.
 */
const PLAY = 300;
const two = (over: Partial<WorldHarnessOptions> = {}) =>
	createWorldHarness({
		starts: [flyer(0), flyer(1)],
		rules: OPEN_AIR,
		clock: 'host',
		script: wander,
		...over
	});

describe('snapshots to two clients of one world (#2433)', () => {
	it.each(PIPES)(
		'on $name, each one taken is the server’s view at that tick, and nearly all are deltas',
		({ pipe }) => {
			const h = two({ pipe });
			h.run(PLAY);
			expect(h.applied.length).toBeGreaterThan(100);
			expect(h.applied.filter((a) => !a.whole)).toEqual([]);
			for (const { snaps, keyframes } of h.wire) {
				expect(snaps).toBeGreaterThan(80);
				// Whole only until the first word comes back.
				expect(keyframes).toBeLessThan(20);
			}
		}
	);

	it.each(PIPES)('on $name, everything that happened is heard once, in order', ({ pipe }) => {
		const h = two({ pipe });
		h.run(PLAY);
		h.drain(60);
		for (const { heard } of h.wire) {
			expect(heard.length).toBeGreaterThan(5);
			expect(heard).toEqual(h.happened);
		}
	});

	it('clocked by the client, a snapshot a step is a delta on the last', () => {
		const h = two({ clock: 'client', starts: [flyer(0)] });
		h.run(PLAY);
		expect(h.applied.length).toBeGreaterThan(PLAY - 5);
		expect(h.applied.every((a) => a.whole)).toBe(true);
		expect(h.wire[0]!.keyframes).toBeLessThan(3);
	});
});
