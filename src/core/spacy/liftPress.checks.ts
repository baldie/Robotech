// What liftPress.test.ts and liftPress.sweep.test.ts share (#2713).
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { stepReads, stepRun, type Run, type RunInput, type RunRules } from '../run';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5&death=off&unhangar=on', { seed: 5, lowPower: false, arrival: true }),
	code
);

export const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

/** One step, through the input record as the local server reads it (#835). */
export function step(
	run: Run,
	down: boolean,
	tick: number,
	presses: { exit?: boolean; exitUp?: boolean } = {}
): Run {
	const device: RunInput = {
		launch: () => false,
		intent: () => level,
		fire: () => false,
		missile: () => false,
		exit: () => presses.exit ?? false,
		exitUp: () => presses.exitUp ?? false,
		exitDown: () => down,
		foot: () => onFoot.STAND_STILL
	};
	const record = sampleInput(device, tick, stepReads(run, rules));
	const latched = createLatch();
	latch(latched, record);
	return stepRun(run, replayInput(latched, record), rules).run;
}

/** In Guardian on the lift's deck, `deck` of the way down (1 the hall's floor), settled and green. */
export function onDeck(deck: number): Run {
	let run: Run = {
		...startRun(rules, { from: 'chase', speed: 150, stages: [{ kind: 'lift', deck }] }),
		lead: null
	};
	for (let i = 0; i < 120; i++) run = step(run, false, i);
	return run;
}

/** Up at the street on the deck, green: ridden up from the hall (a street start rides down at once). */
export function atStreet(): Run {
	let run = onDeck(1);
	for (let i = 0; i < 60; i++) run = step(run, true, 200 + i);
	for (let i = 0; i < 2000 && (run.spacy?.ride || run.spacy?.deck !== 0); i++)
		run = step(run, false, 300 + i);
	for (let i = 0; i < 60; i++) run = step(run, false, 3000 + i);
	return run;
}

/** Ms from the press to the first tick the deck rides, the Use kept down; null if it never does. */
export function rideAfterPress(run: Run): number | null {
	for (let i = 0; i < 120; i++) {
		run = step(run, true, 1000 + i);
		if (run.spacy?.ride) return (i + 1) * STEP_MS;
	}
	return null;
}
