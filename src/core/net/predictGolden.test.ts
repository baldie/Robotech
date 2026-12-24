import { describe, expect, it } from 'vitest';
import { goldenHash, SCRIPTS } from '../golden.checks';
import { GOLDEN } from '../golden.pins';
import { ownHash } from './own';
import { predicted } from './predictGolden.checks';

/**
 * The prediction (./predict) in every form the game has, not only in the air
 * (#2432): a page predicting single player's golden scripts, its server's
 * answers late, plays the same run. `predict.sweep.test.ts` plays them all.
 */
const TICKS = 120;
const named = (name: string) => SCRIPTS.find((s) => s.name === name)!;

describe('a golden script predicted is the golden (#2432)', () => {
	it.each(['deck to flight', 'on foot'])('%s: on the page and on its server', (name) => {
		const { run, truth, drift } = predicted(named(name), TICKS);
		expect(goldenHash(truth)).toBe(GOLDEN[name]![TICKS]);
		expect(goldenHash(run)).toBe(GOLDEN[name]![TICKS]);
		expect(drift.desyncs).toBe(0);
	});

	it('three steps late, the page is still where its hands have put it', () => {
		const { run, truth, drift } = predicted(named('on foot'), TICKS, 3);
		expect(goldenHash(truth)).toBe(GOLDEN['on foot']![TICKS]);
		expect(ownHash(run)).toBe(ownHash(truth));
		expect(drift.desyncs).toBe(0);
		expect(drift.snaps).toBeGreaterThan(100);
	});

	it('a foe that has spotted them turns the hangar lamps red on the page too', () => {
		const { run, truth, drift } = predicted(named('raid'), 260, 3);
		expect(run.spacy).toEqual(truth.spacy);
		// A surprise is a hit or a blow, now and then: never every tick.
		expect(drift.corrections).toBeLessThan(20);
		expect(drift.snaps).toBeGreaterThan(200);
	});
});
