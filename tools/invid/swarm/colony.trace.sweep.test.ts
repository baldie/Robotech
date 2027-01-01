// Every case of ./colony.trace.cases in three development towns, and the same with nobody recording (#4062).
import { describe, expect, it } from 'vitest';
import type { Producer } from '../../../src/core/earth/colony/producers';
import type { RunStep } from '../../../src/core/run';
import { linesOf } from './colony.trace';
import {
	CASE_NAMES,
	CASES,
	hiddenShots,
	shotFrom,
	traced,
	type CaseName,
	type Remade
} from './colony.trace.cases';
import { holds, sameUnrecorded } from './colony.trace.checks';

describe.each(['development-01', 'development-02', 'development-03'])('%s', (town) => {
	it.each(CASE_NAMES)(
		'%s',
		(name) => {
			const { trace, steps } = holds(name, town);
			expect(JSON.stringify(trace).length).toBeLessThan(20_000);
			expect(linesOf(trace).length).toBeGreaterThan(0);
			if (town === 'development-01') sameUnrecorded(name, town, steps);
		},
		60_000
	);
});

const scoutsOf = (steps: readonly RunStep[]) => steps.map(({ run }) => run.scouts!);

describe('nothing of the trace is in what they go by', () => {
	it('the same window shot out from two places is the same to the Scout, to the last field', () => {
		const found = hiddenShots(5, 2)!;
		const [a, b] = [0, 1].map((k) => {
			// Each in a town of its own: one keeps what was broken in it.
			const laid = CASES['hidden-shot'].lay(5, true);
			return traced(shotFrom({ ...laid, run: { ...laid.run, broken: [] } }, found, k));
		});
		const from = [a!, b!].map(({ trace }) => trace.happened[0]!.at);
		expect(Math.hypot(from[0]!.x - from[1]!.x, from[0]!.z - from[1]!.z)).toBeGreaterThan(2);
		const since = ({ steps }: typeof a & object) => {
			const goes = steps.findIndex(({ run }) => run.scouts![0]!.senses);
			expect(goes).toBeGreaterThan(0);
			return scoutsOf(steps.slice(goes, goes + 60));
		};
		expect(since(b!)).toEqual(since(a!));
	});

	it('called by other names and put down to other causes, it all goes the same', () => {
		const renamed: Remade = (all) =>
			all.map(
				(p): Producer =>
					(told) =>
						p(told).map((f) => ({ ...f, key: `nobody:${f.key}`, source: 'script' as const }))
			);
		for (const name of ['late-blast', 'loss'] satisfies CaseName[]) {
			const [as, other] = [undefined, renamed].map((r) => traced(CASES[name].lay(5, true, r)));
			expect(other!.trace.happened.every((h) => h.source === 'script')).toBe(true);
			expect(scoutsOf(other!.steps)).toEqual(scoutsOf(as!.steps));
			expect(other!.trace.faults).toEqual([]);
		}
	});
});
