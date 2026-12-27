// A bunch of Invid staged for a capture (#3417): plain data on the start, as the page sends it.
import { describe, expect, it } from 'vitest';
import { pickShotBunch } from '../earth/bunchPose';
import { dataOf, townOf } from '../earth/scout.checks';
import { standsArmoured } from '../drive/armour';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

// The main street open from end to end: no barricade (#3270) between them.
const OPEN = '&saddlegun=off';
const rules = buildCityRules(dataOf(5, OPEN), code, { sim: townOf(5, OPEN).sim });
const from = (stage: unknown) => ({ from: 'deck', speed: 0, stages: [stage] }) as RunStart;

describe('`?shotbunch=N`, for a capture (#3417)', () => {
	it('is a stage on the wire, a whole few of them and no more', () => {
		expect(pickShotBunch('?shotbunch=6')).toEqual({ kind: 'bunch', count: 6 });
		expect(['', '?shotbunch=x', '?shotbunch=0', '?shotbunch=1.5'].map(pickShotBunch)).toEqual([
			null,
			null,
			null,
			null
		]);
		expect(isRunStart(from({ kind: 'bunch', count: 6 }))).toBe(true);
		for (const count of [0, 1.5, 99, '6'])
			expect(isRunStart(from({ kind: 'bunch', count }))).toBe(false);
	});

	it('starts on the Cyclone, stopped, the bunch ahead and after them; Transform and it is armour', () => {
		const run = startRun(rules, from({ kind: 'bunch', count: 6 }));
		expect(run?.scouts).toHaveLength(6);
		expect(run.drive?.cls).toBe('cyclone');
		let on = stepRun(run, hands({ transform: () => true }), rules).run;
		for (let t = 0; t < 60; t++) on = stepRun(on, hands(), rules).run;
		expect(standsArmoured(on.drive)).toBe(true);
		// They feel its engine, and see it as they come nearer.
		for (const s of on.scouts!) expect(s.alert.state).not.toBe('unaware');
	});
});
