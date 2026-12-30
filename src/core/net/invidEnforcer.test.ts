// An Invid Enforcer staged for a capture (#3426), and the rules that bring one: plain data, as the page sends it.
import { describe, expect, it } from 'vitest';
import { apart, dataOf, townOf } from '../earth/scout.checks';
import { pickShotEnforcer } from '../earth/enforcerPose';
import { code, hands } from '../players/hands.checks';
import { stepRun } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

const OPEN = '&saddlegun=off';
const { sim } = townOf(5, OPEN);
const from = (stage: unknown) => ({ from: 'deck', speed: 0, stages: [stage] }) as RunStart;
const rulesFor = (words: string) => buildCityRules(dataOf(5, `${OPEN}${words}`), code, { sim });
const stage = (off: number, where = 'street') => ({ kind: 'enforcer', off, where });

describe('`?shotenforcer=N`, for a capture (#3426)', () => {
	it('is so many metres off, in the street, past a house or from behind, and nothing else', () => {
		expect(pickShotEnforcer('?shotenforcer=40')).toEqual(stage(40));
		expect(pickShotEnforcer('?shotenforcer=30,house')).toEqual(stage(30, 'house'));
		expect(
			['', '?shotenforcer=x', '?shotenforcer=2', '?shotenforcer=40,moon'].map(pickShotEnforcer)
		).toEqual([null, null, null, null]);
		expect(isRunStart(from(stage(40)))).toBe(true);
		expect(isRunStart(from(stage(40, 'moon')))).toBe(false);
	});

	it.each(['street', 'house'])('has one that far off that fires within seconds: %s', (where) => {
		const rules = rulesFor('&bigger=waves');
		let run = startRun(rules, from(stage(40, where)));
		const one = run.scouts?.[0];
		expect(one?.kind).toBe('enforcer');
		expect(apart(one!.position, run.foot!.position)).toBeGreaterThan(30);
		const lit: number[] = [];
		let through = 0;
		for (let t = 0; t < 60 * 9 && !run.death.mia; t++) {
			const step = stepRun(run, hands(), rules);
			const { heavy } = step.scouts ?? {};
			if (heavy?.lit) lit.push(heavy.lit.n);
			through = Math.max(through, heavy?.beam?.through.length ?? 0);
			run = step.run;
		}
		expect(lit.slice(0, 3)).toEqual([1, 2, 3]);
		if (where === 'house') expect(through).toBeGreaterThan(0);
	});

	it('or stands with its back to them', () => {
		const run = startRun(rulesFor('&bigger=waves'), from(stage(14, 'back')));
		const one = run.scouts?.[0];
		expect(one?.kind).toBe('enforcer');
		const p = run.foot!.position;
		const way = Math.atan2(p.x - one!.position.x, p.z - one!.position.z);
		expect(Math.cos(way - one!.heading)).toBeLessThan(-0.9);
	});
});

it('the town’s rules bring the Enforcer by default, and leave it out with ?bigger=off (#3426, #3745)', () => {
	expect(rulesFor('').scouts!.enforcers).toBeDefined();
	expect(rulesFor('&bigger=waves').scouts!.enforcers).toBeDefined();
	expect(rulesFor('&bigger=enforcer').scouts!.enforcers).toBeDefined();
	expect(rulesFor('&bigger=off').scouts!.enforcers).toBeUndefined();
});
