import { describe, expect, it } from 'vitest';
import { buildCityRules } from '../net/cityRules';
import { code, data, sim } from '../net/cityRules.checks';
import { createRun, stepRun, type Run, type RunInput } from '../run';
import { craftFades } from './bodyFade';

/** Hands off the stick: the craft flies on as the arrival leaves it. */
const HANDS_OFF: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};

describe('the craft fades at a wall in a run that flew into the city (#3088)', () => {
	const rules = buildCityRules(data(), code, { sim: sim() });

	it('waits out the way down, then fades from the handover on, though the run keeps its arrival', () => {
		let run: Run = createRun(rules, 'arrival', 150);
		const seen = new Map<string, Set<boolean>>();
		for (let i = 0; i < 60 * 8; i++) {
			const phase = run.arrival!.phase;
			seen.set(phase, (seen.get(phase) ?? new Set()).add(craftFades(true, run)));
			run = stepRun(run, HANDS_OFF, rules).run;
		}
		expect(run.arrival?.phase).toBe('flight');
		expect(Object.fromEntries([...seen].map(([phase, on]) => [phase, [...on]]))).toEqual({
			descent: [false],
			handover: [true],
			flight: [true]
		});
	});

	it('fades in a run that starts with its arrival over, and in one with none', () => {
		const chase = createRun(rules, 'chase', 150);
		expect(chase.arrival?.phase).toBe('flight');
		expect(craftFades(true, chase)).toBe(true);
		expect(craftFades(true, { intro: null, arrival: null })).toBe(true);
	});

	it('never fades for an eye that is not the chase view, nor on the launch', () => {
		const chase = createRun(rules, 'chase', 150);
		expect(craftFades(false, chase)).toBe(false);
		const intro = {} as NonNullable<Run['intro']>;
		expect(craftFades(true, { intro, arrival: null })).toBe(false);
	});
});
