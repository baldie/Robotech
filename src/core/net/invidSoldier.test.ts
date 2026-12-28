// An Invid Soldier staged for a capture (#3424): plain data on the start, as the page sends it.
import { describe, expect, it } from 'vitest';
import { apart, dataOf, townOf } from '../earth/scout.checks';
import { pickShotSoldier } from '../earth/soldierPose';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

const OPEN = '&saddlegun=off';
const { sim } = townOf(5, OPEN);
const from = (stage: unknown) => ({ from: 'deck', speed: 0, stages: [stage] }) as RunStart;

describe('`?shotsoldier=N`, for a capture (#3424)', () => {
	it('is so many metres off, and nothing else', () => {
		expect(pickShotSoldier('?shotsoldier=20')).toEqual({ kind: 'soldier', off: 20 });
		expect(
			['', '?shotsoldier=x', '?shotsoldier=2', '?shotsoldier=500'].map(pickShotSoldier)
		).toEqual([null, null, null, null]);
		expect(isRunStart(from({ kind: 'soldier', off: 60 }))).toBe(true);
		expect(isRunStart(from({ kind: 'soldier', off: 'far' }))).toBe(false);
	});

	it('stands one that far down the street with a few Scouts round it, about to call', () => {
		const rules = buildCityRules(dataOf(5, `${OPEN}&bigger=waves`), code, { sim });
		let run = startRun(rules, from({ kind: 'soldier', off: 20 }));
		const chief = run.scouts!.find((s) => s.kind === 'soldier');
		expect(chief).toBeDefined();
		expect(apart(chief!.position, run.foot!.position)).toBeCloseTo(20, 0);
		expect(run.scouts!.length).toBeGreaterThan(3);
		let calls = 0;
		for (let t = 0; t < 180; t++) {
			const step = stepRun(run, hands(), rules);
			calls += step.scouts?.calls?.length ?? 0;
			run = step.run;
		}
		expect(calls).toBe(1);
	});
});
