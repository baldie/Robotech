// The slower cases of shotStages.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { liftNow, useOffer } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData } from '.';
import { isRunStart, shotCarSide, startRun } from './start';
import { code, fresh, freshCity, volleyRun } from './shotStages.checks';

describe('the shot stages (#1315)', () => {
	it('steps to the volley on the marked: stepRun marks the pods and fires on them, the same run twice', () => {
		const a = volleyRun(fresh());
		// The pose marks its own two pods (#1282); from the first step stepRun marks all three.
		expect(a[1]!.beacon?.marked.length).toBe(3);
		const fired = a.find((r) => (r.beacon?.strike?.rounds.length ?? 0) > 0);
		expect(fired).toBeDefined();
		const b = volleyRun(freshCity());
		expect(JSON.stringify(b[b.length - 1])).toBe(JSON.stringify(a[a.length - 1]));
	});
});

describe('?shotcarside= (#2356)', () => {
	it('stands a Battloid across the nearest car, so the Use lifts it', () => {
		expect(shotCarSide('?shotcarside=9')).toBe(9);
		expect(shotCarSide('?shotcarside=x')).toBe(0);
		expect(shotCarSide('')).toBe(0);
		const search = '?cityseed=5&death=off&at=backtohull';
		const r = buildCityRules(
			cityRulesData(search, { seed: 5, lowPower: false, arrival: true }),
			code
		);
		const start = {
			from: 'title' as const,
			speed: 0,
			stages: [{ kind: 'carside' as const, ahead: 9 }]
		};
		expect(isRunStart(start)).toBe(true);
		const run = startRun(r, start);
		expect(run.mode?.form).toBe('battloid');
		expect(liftNow(run, r)).not.toBeNull();
		expect(useOffer(run, r)).toBe('lift');
	});
});
