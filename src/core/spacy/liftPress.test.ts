/**
 * The lift rides on the transform's hold, timed from the press itself (#1842).
 * On a real city's run with the hangar on, stepped by `stepRun` through the
 * input record (core/net) as the game is, the Use down from the press on: the
 * step times it (#2430, core/input/tapHold, the same threshold Battloid to
 * Fighter fires on). The ride must start `HOLDS.press` after the press, not that plus the
 * lift's own hold again (the review of 4681cea: about 700 ms).
 */
import { describe, expect, it } from 'vitest';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { type Run } from '../run';
import { liftOffer } from './lift';
import { step, onDeck, atStreet, rideAfterPress } from './liftPress.checks';

describe("the lift's hold, from the press (#1842)", () => {
	it('rides down from the street HOLDS.press after the press, as Battloid to Fighter fires', () => {
		const street = atStreet();
		expect(liftOffer(street.spacy)).toBe('lower');
		const ms = rideAfterPress(street);
		expect(ms).not.toBeNull();
		expect(ms!).toBeGreaterThanOrEqual(HOLDS.press - 0.001);
		expect(ms!).toBeLessThan(HOLDS.press + STEP_MS + 0.001);
	});

	it('rides up from the hall on the same hold', () => {
		const hall = onDeck(1);
		expect(liftOffer(hall.spacy)).toBe('raise');
		const ms = rideAfterPress(hall);
		expect(ms).not.toBeNull();
		expect(ms!).toBeLessThan(HOLDS.press + STEP_MS + 0.001);
	});
});

describe('the quiet after a throw, on the deck (#2475), where the tap gets out on its release', () => {
	/** The Use tapped: down on step 0, let go on step `up`; whether the pilot is out after `n` steps. */
	function tap(run: Run, up: number, n: number): Run {
		for (let i = 0; i < n; i++)
			run = step(run, false, 4000 + i, { exit: i === 0, exitUp: i === up });
		return run;
	}

	it('a press in the quiet let go after it never gets out; a fresh tap does', () => {
		const street = atStreet();
		expect(tap(street, 6, 10).foot).not.toBeNull();
		const quiet: Run = { ...street, exitQuietUntil: street.clock + 3 * STEP_MS };
		const after = tap(quiet, 6, 30);
		expect(after.foot).toBeNull();
		expect(tap(after, 6, 10).foot).not.toBeNull();
	});
});
