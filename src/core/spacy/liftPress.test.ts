/**
 * The lift rides on the transform's hold, timed from the press itself (#1842).
 * On a real city's run with the hangar on, stepped by `stepRun` through the
 * input record (core/net) as the game is, with the Use's `held` level made the
 * way the device makes it: false until the press has been down `HOLD_MS`
 * (core/input/tapHold, the same threshold Battloid to Fighter fires on), then
 * true. The ride must start `HOLDS.press` after the press, not that plus the
 * lift's own hold again (the review of 4681cea: about 700 ms).
 */
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { HOLDS } from '../hold/hold';
import type { InputIntent } from '../input/intent';
import { createTapHold } from '../input/tapHold';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { stepReads, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { liftOffer } from './lift';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5&death=off&unhangar=on', { seed: 5, lowPower: false, arrival: true }),
	code
);

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

/** One step, through the input record as the local server reads it (#835). */
function step(
	run: Run,
	held: boolean,
	tick: number,
	presses: { exit?: boolean; exitTap?: boolean } = {}
): Run {
	const device: RunInput = {
		launch: () => false,
		intent: () => level,
		fire: () => false,
		missile: () => false,
		exit: () => presses.exit ?? false,
		exitTap: () => presses.exitTap ?? false,
		exitHeld: () => held,
		foot: () => onFoot.STAND_STILL
	};
	const record = sampleInput(device, tick, stepReads(run, rules));
	const latched = createLatch();
	latch(latched, record);
	return stepRun(run, replayInput(latched, record), rules).run;
}

/** In Guardian on the lift's deck, `deck` of the way down (1 the hall's floor), settled and green. */
function onDeck(deck: number): Run {
	let run: Run = {
		...startRun(rules, { from: 'chase', speed: 150, stages: [{ kind: 'lift', deck }] }),
		lead: null
	};
	for (let i = 0; i < 120; i++) run = step(run, false, i);
	return run;
}

/** Up at the street on the deck, green: ridden up from the hall (a street start rides down at once). */
function atStreet(): Run {
	let run = onDeck(1);
	for (let i = 0; i < 60; i++) run = step(run, true, 200 + i);
	for (let i = 0; i < 2000 && (run.spacy?.ride || run.spacy?.deck !== 0); i++)
		run = step(run, false, 300 + i);
	for (let i = 0; i < 60; i++) run = step(run, false, 3000 + i);
	return run;
}

/** Ms from the press to the first tick the deck rides, the Use kept down; null if it never does. */
function rideAfterPress(run: Run): number | null {
	// The device's press: a hold once it has been down HOLD_MS, stepped before the record is sampled.
	const press = createTapHold();
	press.down('use');
	for (let i = 0; i < 120; i++) {
		press.step(STEP_MS);
		run = step(run, press.progress >= 1, 1000 + i);
		if (run.spacy?.ride) return (i + 1) * STEP_MS;
	}
	return null;
}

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

	it('a press let go before HOLDS.press never rides', () => {
		let run = atStreet();
		expect(liftOffer(run.spacy)).toBe('lower');
		const press = createTapHold();
		press.down('use');
		for (let i = 0; i * STEP_MS < HOLDS.press - STEP_MS; i++) {
			press.step(STEP_MS);
			run = step(run, press.progress >= 1, 1000 + i);
		}
		press.up('use');
		for (let i = 0; i < 60; i++) run = step(run, false, 2000 + i);
		expect(run.spacy?.ride).toBeNull();
		expect(run.spacy?.deck).toBe(0);
	});
});

describe('the quiet after a throw, on the deck (#2475), where the tap gets out on its release', () => {
	/** The Use tapped: down on step 0, let go on step `up`; whether the pilot is out after `n` steps. */
	function tap(run: Run, up: number, n: number): Run {
		for (let i = 0; i < n; i++)
			run = step(run, false, 4000 + i, { exit: i === 0, exitTap: i === up });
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
