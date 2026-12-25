import { describe, expect, it } from 'vitest';
import type { InputRecord } from './messages';
import { ACTS, isRunAct } from './acts';
import { createLatch, latch, replayInput } from './input';
import { record } from './mp/script.checks';
import { createSharedRoom } from './mp/sharedRoom.checks';
import { OPEN_AIR } from './predict.checks';
import type { View } from './view';
import { createLoopback, createNetClient } from './transport';

/**
 * Gravity fixed at 2.0x (#3022) wherever the run is stepped: a page playing
 * alone, a page in a shared world and the server that world is on. No act
 * changes it any more.
 */
const EARTH = 9.81;

/** To Guardian at once, then hands off: it falls. */
const letGo = (tick: number): InputRecord =>
	record(tick, { presses: tick === 0 ? ['transform'] : [] });

type Body = Pick<View, 'craft' | 'mode'>;
/** A height for each tick it fell as a whole Guardian, off its feet. */
const watch = () => {
	const heights: number[] = [];
	return {
		see(run: Body) {
			if (run.mode?.form === 'guardian' && run.mode.progress >= 1 && !run.mode.grounded)
				heights.push(run.craft.position.y);
		},
		/** How hard it was pulled down (m/s^2), over the fall's last three ticks. */
		get pull() {
			expect(heights.length, 'ticks of falling').toBeGreaterThan(10);
			const [a, b, c] = heights.slice(-3) as [number, number, number];
			return -(c - 2 * b + a) * 60 * 60;
		}
	};
};

describe('one gravity for everybody (#3022)', () => {
	it('a page playing alone falls at 2.0x', () => {
		const client = createNetClient(createLoopback());
		let run = client.start({ from: 'deck', speed: 120, stages: [] }, OPEN_AIR);
		const fall = watch();
		for (let t = 0; t < 120; t++) {
			const device = createLatch();
			const hands = letGo(t);
			latch(device, hands);
			run = client.step(run, replayInput(device, hands), OPEN_AIR).run;
			fall.see(run);
		}
		expect(fall.pull).toBeCloseTo(2 * EARTH, 1);
	});

	it('so do both players of a shared world, on their pages and on its server alike', () => {
		const h = createSharedRoom({ script: (_, t) => letGo(t), world: { hashEvery: 30 } });
		const seen = h.pages.map(() => ({ page: watch(), server: watch() }));
		for (let t = 0; t < 120; t++) {
			h.run(1);
			h.pages.forEach((p, i) => {
				if (p.run) seen[i]!.page.see(p.run);
				if (p.run) seen[i]!.server.see(h.inside.truth(p.mp.you!) as Body);
			});
		}
		expect(seen).toHaveLength(2);
		for (const { page, server } of seen) {
			expect(server.pull).toBeCloseTo(2 * EARTH, 1);
			expect(page.pull).toBeCloseTo(2 * EARTH, 1);
		}
		for (const p of h.pages) {
			expect(p.client.drift!.desyncs).toBe(0);
			expect(p.client.drift!.hashMisses).toBe(0);
		}
	});

	it('there is no act to change it: the server knows none', () => {
		expect(ACTS).not.toContain('gravity');
		for (const scale of [0.5, 1, 2, 3]) expect(isRunAct({ kind: 'gravity', scale })).toBe(false);
	});
});
