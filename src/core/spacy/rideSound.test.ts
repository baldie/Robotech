/**
 * David's lift sound starts as the deck leaves a stop (#2419): the step's
 * `spacyRide`, once each way, on a real city's run with the hangar on, stepped
 * by `stepRun` through the input record as the game is (as liftPress.test).
 * And the camera rides overhead for the travel, back on the chase seat at
 * either stop (core/camera/liftOverhead).
 */
import { describe, expect, it } from 'vitest';
import { liftOverheadWeight } from '../camera/liftOverhead';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { stepReads, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { LIFT } from './lift';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5&death=off&unhangar=on', { seed: 5, lowPower: false, arrival: true }),
	code
);

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

function step(run: Run, held: boolean, tick: number): RunStep {
	const device: RunInput = {
		launch: () => false,
		intent: () => level,
		fire: () => false,
		missile: () => false,
		exit: () => false,
		exitTap: () => false,
		exitHeld: () => held,
		foot: () => onFoot.STAND_STILL
	};
	const record = sampleInput(device, tick, stepReads(run, rules));
	const latched = createLatch();
	latch(latched, record);
	return stepRun(run, replayInput(latched, record), rules);
}

/** Every step from a ride's start (the Use held a second) to its stop and a second more. */
function ride(run: Run, tick: number): RunStep[] {
	const steps: RunStep[] = [];
	for (let i = 0; i < 60; i++) steps.push(step(steps.at(-1)?.run ?? run, true, tick + i));
	for (let i = 0; i < 2000; i++) {
		const s = step(steps.at(-1)!.run, false, tick + 60 + i);
		steps.push(s);
		if (!s.run.spacy?.ride && i > 60) break;
	}
	return steps;
}

/** In Guardian down in the hall on the lift's deck, settled. */
function inHall(): Run {
	let run: Run = {
		...startRun(rules, { from: 'chase', speed: 150, stages: [{ kind: 'lift', deck: 1 }] }),
		lead: null
	};
	for (let i = 0; i < 120; i++) run = step(run, false, i).run;
	return run;
}

describe('the hangar lift sound and camera (#2419)', () => {
	const up = ride(inHall(), 200);
	const top = up.at(-1)!.run;
	const down = ride(
		Array.from({ length: 60 }).reduce<Run>((r, _, i) => step(r, false, 3000 + i).run, top),
		4000
	);

	it('the deck rides up from the hall and back down to it', () => {
		expect(top.spacy?.deck).toBe(0);
		expect(down.at(-1)!.run.spacy?.deck).toBe(1);
	});

	it('starts once each way, on the tick the deck leaves its stop', () => {
		for (const [steps, dir, from] of [
			[up, 'up', 1],
			[down, 'down', 0]
		] as const) {
			const at = steps.flatMap((s, i) => (s.spacyRide ? [i] : []));
			expect(at).toHaveLength(1);
			const i = at[0]!;
			expect(steps[i]!.spacyRide!.dir).toBe(dir);
			expect(steps[i - 1]!.run.spacy!.deck).toBe(from);
			expect(steps[i]!.run.spacy!.deck).not.toBe(from);
		}
	});

	it('travels as long as the recording runs its motor (LIFT.rideMs)', () => {
		for (const steps of [up, down]) {
			const start = steps.findIndex((s) => s.spacyRide);
			const stop = steps.findIndex((s, i) => i > start && !s.run.spacy?.ride);
			expect((stop - start) * STEP_MS).toBeGreaterThanOrEqual(LIFT.rideMs - 2 * STEP_MS);
			expect((stop - start) * STEP_MS).toBeLessThanOrEqual(LIFT.rideMs + 2 * STEP_MS);
		}
	});

	it('puts the camera overhead for the travel and hands it back at each stop', () => {
		for (const steps of [up, down]) {
			const w = steps.map((s) => liftOverheadWeight(s.run.spacy));
			const start = steps.findIndex((s) => s.spacyRide);
			// Before the deck moves (the ride up waiting on its door too) and after it stops: the chase seat.
			expect(w.slice(0, start).every((x) => x === 0)).toBe(true);
			expect(w.at(-1)).toBe(0);
			// Fully overhead through the middle of the travel.
			const middle = steps.findIndex((s) => Math.abs((s.run.spacy?.deck ?? 0) - 0.5) < 0.02);
			expect(w[middle]).toBe(1);
		}
	});
});
