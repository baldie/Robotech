/**
 * No shooting in the U.N. Spacy hangar (#1731), as one rule of the hangar
 * place (#1763). On a real city's run with the hangar on, stepped by `stepRun`
 * through the input record (core/net), as the game is: the trigger held and
 * the missile pressed in the hall, riding down and riding up fire nothing; on
 * the street they fire; a trigger held through the ride up needs a new press.
 */
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { HOLD_MS } from '../input/tapHold';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { stepReads, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { LIFT } from '../spacy/lift';
import { canShootNow, SOLO_PILOT } from './place';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5&death=off&unhangar=on', { seed: 5, lowPower: false, arrival: true }),
	code
);

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

interface Act {
	readonly fire?: boolean;
	readonly missile?: boolean;
	readonly held?: boolean;
	readonly exit?: boolean;
	readonly tap?: boolean;
}

/** One step, through the input record as the local server reads it (#835). */
function step(run: Run, act: Act, tick = 0): Run {
	const device: RunInput = {
		launch: () => false,
		intent: () => level,
		fire: () => !!act.fire,
		missile: () => !!act.missile,
		exit: () => !!act.exit,
		exitTap: () => !!act.tap,
		exitHeld: () => !!act.held,
		foot: () => onFoot.STAND_STILL
	};
	const record = sampleInput(device, tick, stepReads(run, rules));
	const held = createLatch();
	latch(held, record);
	return stepRun(run, replayInput(held, record), rules).run;
}

function play(run: Run, act: Act, n: number): Run {
	for (let i = 0; i < n; i++) run = step(run, act, i);
	return run;
}

/** In Guardian on the lift's deck, `deck` of the way down (1 the hall's floor), settled. */
function onDeck(deck: number): Run {
	const run = startRun(rules, { from: 'chase', speed: 150, stages: [{ kind: 'lift', deck }] });
	return play({ ...run, lead: null }, {}, 60);
}

const fired = (run: Run) => run.gun?.fired ?? 0;
// The Use's normal hold (#1730): past the tap, then the ring's full fill.
const ridden = Math.ceil((HOLD_MS + LIFT.holdMs) / STEP_MS) + 5;

describe('no shooting in the U.N. Spacy hangar (#1731, #1763)', () => {
	it('has a hangar, and every pilot’s place on the run', () => {
		expect(rules.spacy?.hangar).toBeTruthy();
		expect(rules.places).toBeTruthy();
		expect(onDeck(1).places?.[SOLO_PILOT]).toBeTruthy();
	});

	it('on the hall’s floor: the trigger held and the missile pressed fire nothing', () => {
		const hall = onDeck(1);
		expect(hall.places?.[SOLO_PILOT]?.kind).toBe('hangar');
		expect(canShootNow(hall.places)).toBe(false);
		const after = play(hall, { fire: true, missile: true }, 60);
		expect(fired(after)).toBe(fired(hall));
		expect(after.gun?.rounds ?? []).toEqual(hall.gun?.rounds ?? []);
		expect(after.missiles?.queued ?? 0).toBe(0);
		expect(after.meters?.gun).toEqual(hall.meters?.gun);
	});

	it('the pilot out on the hall’s floor is in the hangar too', () => {
		let run = onDeck(1);
		run = step(step(run, { exit: true }), { tap: true });
		run = play(run, {}, 5);
		expect(run.foot).not.toBeNull();
		expect(run.places?.[SOLO_PILOT]?.kind).toBe('hangar');
		expect(canShootNow(run.places)).toBe(false);
	});

	it('riding down: the whole ride counts, from the first tick the deck moves', () => {
		// On the deck at the street, the door open: the ride down starts at once (core/spacy/pose).
		let run = startRun(rules, { from: 'chase', speed: 150, stages: [{ kind: 'lift', deck: 0 }] });
		run = { ...run, lead: null };
		const before = fired(run);
		let rode = 0;
		for (let i = 0; i < 2000 && run.spacy?.deck !== 1; i++) {
			run = step(run, { fire: true }, i);
			if (run.spacy?.ride === 'down') {
				rode++;
				expect(run.places?.[SOLO_PILOT]?.kind).toBe('hangar');
			}
		}
		expect(rode).toBeGreaterThan(60);
		expect(run.spacy?.deck).toBe(1);
		expect(fired(run)).toBe(before);
	});

	it('riding up: nothing fires; at the top a trigger held through the ride needs a new press', () => {
		let run = onDeck(1);
		const before = fired(run);
		expect(run.spacy?.ride).toBeNull();
		// Hold the Use and the trigger: the deck rides up to the street.
		run = play(run, { held: true, fire: true }, ridden);
		expect(run.spacy?.ride).toBe('up');
		for (let i = 0; i < 2000 && run.spacy?.ride; i++) run = step(run, { fire: true }, i);
		expect(run.spacy?.ride).toBeNull();
		expect(run.spacy?.deck).toBe(0);
		// Up on the street, the trigger still held: latched, nothing fires.
		run = play(run, { fire: true }, 30);
		expect(run.places?.[SOLO_PILOT]?.kind).toBe('street');
		expect(run.places?.[SOLO_PILOT]?.latched).toBe(true);
		expect(fired(run)).toBe(before);
		// Let go, press again: it fires.
		run = play(run, {}, 2);
		expect(canShootNow(run.places)).toBe(true);
		run = play(run, { fire: true }, 30);
		expect(fired(run)).toBeGreaterThan(before);
	});
});
