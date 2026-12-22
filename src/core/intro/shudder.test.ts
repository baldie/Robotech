import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { REST } from '../collision/shake';
import { STEP_MS } from '../loop';
import { createIntro, defaultIntroTuning, stepIntro, type IntroState } from './launch';
import { catapultShudder, defaultShudder, pickShudderScale, shudderAt } from './shudder';

const R = defaultGrazeTuning.radius;
const { jolt, rumble } = defaultShudder;

function until(state: IntroState, phase: IntroState['phase']) {
	for (let i = 0; i < 60 * 60 && state.phase !== phase; i++) {
		state = stepIntro(state, STEP_MS, false, defaultIntroTuning, R);
	}
	return state;
}

describe('the catapult shudder (#168)', () => {
	it('strikes hardest at the kick: the jolt and the rumble together', () => {
		expect(shudderAt(0)).toBeCloseTo(jolt + rumble, 9);
	});

	it('drops the jolt sharply, to under a third inside a tenth of a second', () => {
		expect(shudderAt(100)).toBeLessThan((jolt + rumble) / 3);
	});

	it('decays all through the stroke, never rising', () => {
		let last = Infinity;
		for (let ms = 0; ms <= 5000; ms += STEP_MS) {
			const a = shudderAt(ms);
			expect(a).toBeLessThanOrEqual(last);
			last = a;
		}
	});

	it('still shudders halfway down the deck, and has come to rest by the handover', () => {
		// The stroke's real length, step by step, to the handover.
		const launch = until(createIntro('deck'), 'launch');
		let state = launch;
		let ms = 0;
		while (state.phase === 'launch') {
			ms = state.phaseMs;
			state = stepIntro(state, STEP_MS, false, defaultIntroTuning, R);
		}
		expect(shudderAt(ms / 2)).toBeGreaterThan(4 * REST);
		// Under REST a graze shake stops (core/collision/shake), so the cut to
		// no shake at the handover is one nobody can see.
		expect(shudderAt(ms)).toBeLessThan(REST);
	});

	it('scales the whole envelope, to nothing at 0', () => {
		expect(shudderAt(0, defaultShudder, 0.25)).toBeCloseTo((jolt + rumble) * 0.25, 9);
		expect(shudderAt(500, defaultShudder, 0)).toBe(0);
	});

	it('shakes only on the stroke: still on the title and the deck, gone at the handover', () => {
		const deck = createIntro('deck');
		expect(catapultShudder(createIntro('title'), 0, 1).amplitude).toBe(0);
		expect(catapultShudder(deck, 0, 1).amplitude).toBe(0);
		const launch = until(deck, 'launch');
		expect(launch.phaseMs).toBe(0);
		expect(catapultShudder(launch, 0, 1).amplitude).toBeCloseTo(jolt + rumble, 9);
		expect(catapultShudder(until(launch, 'flight'), 0, 1).amplitude).toBe(0);
		expect(catapultShudder(null, 0, 1).amplitude).toBe(0);
	});

	it('runs on the stroke clock, between steps too, so it is the same every launch', () => {
		const launch = until(createIntro('deck'), 'launch');
		const later = stepIntro(launch, STEP_MS, false, defaultIntroTuning, R);
		const a = catapultShudder(later, 5, 1);
		expect(a.time).toBeCloseTo(STEP_MS + 5, 9);
		expect(a.amplitude).toBeCloseTo(shudderAt(STEP_MS + 5), 9);
		expect(catapultShudder(later, 5, 1)).toEqual(a);
	});
});

describe('pickShudderScale', () => {
	it('shakes in full by default, and at a quarter for prefers-reduced-motion', () => {
		expect(pickShudderScale('', false)).toBe(1);
		expect(pickShudderScale('', true)).toBe(defaultShudder.reducedMotion);
		expect(defaultShudder.reducedMotion).toBeLessThan(0.5);
	});

	it('takes ?shudder=<scale> or off, and the reduced-motion cut still applies', () => {
		expect(pickShudderScale('?shudder=2', false)).toBe(2);
		expect(pickShudderScale('?shudder=off', false)).toBe(0);
		expect(pickShudderScale('?shudder=0', false)).toBe(0);
		expect(pickShudderScale('?shudder=2', true)).toBe(2 * defaultShudder.reducedMotion);
	});

	it('ignores nonsense', () => {
		for (const search of ['?shudder=', '?shudder=abc', '?shudder=-1', '?shudder=99']) {
			expect(pickShudderScale(search, false)).toBe(1);
		}
	});
});
