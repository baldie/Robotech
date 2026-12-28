// The obstacle course (#3504) in one town: the lures and the pulses beside their controls, and the way that is shut.
import { describe, expect, it } from 'vitest';
import { casesOf } from './protocol';
import { reduce } from './protocol.reduce';
import { play } from './scenarios';
import { course, groundAt } from './scenarios.checks';

describe.each([
	['development-01', 5, 0],
	['development-02', 3, 1]
] as const)('%s, %i Invid and %i of them a Soldier', (town, total, leaders) => {
	const of = course(town, total, leaders, ['decoy', 'cascade', 'sealed']);

	it('has nobody through a wall there is no way through, however long they try', () => {
		for (const row of [of('sealed').main, of('sealed').beside]) {
			expect(row.agents!.seeingMs).toBeGreaterThan(0);
			expect(row.measures).toMatchObject({ contact: false, attempts: 0 });
		}
	});

	it('has a pulse the first alone feels, and one they all do; what else stirred them is told apart', () => {
		const { main, beside } = of('cascade');
		const scouts = Array.from({ length: total - leaders }, (_, k) => k + 1);
		expect(main.truth!.pulses.map((p) => p.reached)).toEqual([[1]]);
		expect(beside.truth!.pulses.map((p) => p.reached)).toEqual([scouts]);
		const [first, ...rest] = main.spread!.stirred;
		expect(first).toMatchObject({ id: 1, by: 'pulse' });
		expect(first!.afterMs).toBeLessThan(100);
		for (const s of rest) expect(s.by).not.toBe('pulse');
	});

	it('draws them with a cracked cell, and not with a sealed one', () => {
		const { main, beside } = of('decoy');
		expect(main.measures!.drawn).toBeGreaterThan(0);
		expect(beside.measures!.drawn).toBe(0);
	});
});

it('hands the scorecard an encounter it takes, for the case it is of alone', () => {
	const [c] = casesOf('development', ['development-01'], [{ total: 1, leaders: 0 }]);
	const { row, encounter } = play(c!, 'main', groundAt('development-01'));
	expect(reduce(c!, encounter!)).toEqual({ faults: [], measures: row.measures });
	expect(reduce({ ...c!, rng: c!.rng + 1 }, encounter!).faults).toContain('another random stream');
});
