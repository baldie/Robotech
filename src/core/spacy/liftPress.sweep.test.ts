// The slower cases of liftPress.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { liftOffer } from './lift';
import { step, atStreet } from './liftPress.checks';

describe("the lift's hold, from the press (#1842)", () => {
	it('a press let go before HOLDS.press never rides', () => {
		let run = atStreet();
		expect(liftOffer(run.spacy)).toBe('lower');
		for (let i = 0; i * STEP_MS < HOLDS.press - STEP_MS; i++) run = step(run, true, 1000 + i);
		for (let i = 0; i < 60; i++) run = step(run, false, 2000 + i, { exitUp: i === 0 });
		expect(run.spacy?.ride).toBeNull();
		expect(run.spacy?.deck).toBe(0);
	});
});
