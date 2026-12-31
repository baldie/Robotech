// An Invid Shock Trooper staged for a capture (#3425), and the rules that bring one: plain data, as the page sends it.
import { describe, expect, it } from 'vitest';
import { apart, dataOf, townOf } from '../earth/scout.checks';
import { pickShotTrooper } from '../earth/trooperPose';
import { code, hands } from '../players/hands.checks';
import { stepRun } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

const OPEN = '&saddlegun=off';
const { sim } = townOf(5, OPEN);
const from = (stage: unknown) => ({ from: 'deck', speed: 0, stages: [stage] }) as RunStart;
const rulesFor = (words: string) => buildCityRules(dataOf(5, `${OPEN}${words}`), code, { sim });

describe('`?shottrooper=N`, for a capture (#3425)', () => {
	it('is so many metres off, and nothing else', () => {
		expect(pickShotTrooper('?shottrooper=40')).toEqual({ kind: 'trooper', off: 40 });
		expect(
			['', '?shottrooper=x', '?shottrooper=2', '?shottrooper=500'].map(pickShotTrooper)
		).toEqual([null, null, null, null]);
		expect(isRunStart(from({ kind: 'trooper', off: 40 }))).toBe(true);
		expect(isRunStart(from({ kind: 'trooper', off: 'far' }))).toBe(false);
	});

	it('under 10 m has one on its feet right in front of them, that takes hold of them (#4073)', () => {
		expect(pickShotTrooper('?shottrooper=4')).toEqual({ kind: 'trooper', off: 4 });
		expect(isRunStart(from({ kind: 'trooper', off: 15 }))).toBe(false);
		const rules = rulesFor('&bigger=waves');
		let run = startRun(rules, from({ kind: 'trooper', off: 4 }));
		expect(apart(run.scouts![0]!.position, run.foot!.position)).toBeCloseTo(4, 1);
		for (let t = 0; t < 60; t++) run = stepRun(run, hands(), rules).run;
		expect(run.foot!.tossed?.how).toBe('held');
	});

	it('has one that far off under a yard, on its way: a ridge, a swell, and up in front of them', () => {
		const rules = rulesFor('&bigger=waves');
		let run = startRun(rules, from({ kind: 'trooper', off: 40 }));
		const [one] = run.scouts!;
		expect(one!.kind).toBe('shockTrooper');
		expect(apart(one!.position, run.foot!.position)).toBeGreaterThan(30);
		const seen = { ridges: 0, swells: 0, breaks: 0 };
		for (let t = 0; t < 60 * 9; t++) {
			const step = stepRun(run, hands(), rules);
			seen.ridges += step.scouts?.ridges?.length ?? 0;
			seen.swells += step.scouts?.swells?.length ?? 0;
			seen.breaks += step.scouts?.breaks?.length ?? 0;
			run = step.run;
		}
		expect(seen.ridges).toBeGreaterThan(3);
		expect(seen.swells).toBe(1);
		expect(seen.breaks).toBe(1);
	});
});

it('the town’s rules bring the Shock Troopers by default, and leave them out with ?bigger=off (#3425, #3745)', () => {
	expect(rulesFor('').scouts!.troopers).toBeDefined();
	expect(rulesFor('&bigger=waves').scouts!.troopers).toBeDefined();
	expect(rulesFor('&bigger=trooper').scouts!.troopers).toBeDefined();
	expect(rulesFor('&bigger=off').scouts!.troopers).toBeUndefined();
});
