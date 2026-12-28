// The obstacle course (#3504) in one town: getting to a quarry, and getting away from them.
// ./scenarios.lures.sweep.test.ts has the lures, the pulses and the way that is shut; ./scenarios.test.ts a sample.
import { describe, expect, it } from 'vitest';
import { course } from './scenarios.checks';

describe('contact and escape, three Scouts', () => {
	const of = course('development-01', 3, 0, [
		...['pursuit', 'routes', 'choke', 'blocked', 'tend'],
		...['lost', 'escape']
	]);

	it('gives them a quarry they can get to, and one they can lose', () => {
		for (const kind of ['pursuit', 'routes', 'choke', 'blocked', 'tend'])
			expect(of(kind).main.measures!.contact, kind).toBe(true);
		// All three Scouts get through the opening without wedging (#3618).
		expect(of('choke').main.measures!.many).toBe(1);
		expect(of('choke').main.measures!.jammed).toBeLessThan(0.1);
		expect(of('lost').main).toMatchObject({ truth: { end: 'escaped' } });
	});

	it('interrupts one at its plant', () => {
		const { agents } = of('tend').main;
		expect(agents!.tendingMs).toBeGreaterThan(1000);
		expect(agents!.spottedMs['1']).toBeGreaterThan(1000);
	});

	it('cuts the engine, and nothing of the quarry is felt after', () => {
		const { truth } = of('escape').main;
		expect(truth!.engineOffMs).toBeLessThan(2000);
		expect(truth!.pulses.every((p) => p.runs)).toBe(true);
	});
});
