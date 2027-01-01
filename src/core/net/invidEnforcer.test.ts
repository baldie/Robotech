// An Invid Enforcer staged for a capture (#3426), and the rules that bring one: plain data, as the page sends it.
import { describe, expect, it } from 'vitest';
import { apart, dataOf, townOf } from '../earth/scout.checks';
import { pickShotEnforcer } from '../earth/enforcerPose';
import type { Vec3 } from '../math';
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
		let onHouse = false;
		for (let t = 0; t < 60 * 9 && !run.death.mia; t++) {
			const step = stepRun(run, hands(), rules);
			const { heavy } = step.scouts ?? {};
			if (heavy?.lit) lit.push(heavy.lit.n);
			onHouse ||= heavy?.beam?.building !== undefined;
			run = step.run;
		}
		expect(lit.slice(0, 3)).toEqual([1, 2, 3]);
		if (where === 'house') expect(onHouse).toBe(true);
	});

	it('or stands with its back to them', () => {
		const run = startRun(rulesFor('&bigger=waves'), from(stage(14, 'back')));
		const one = run.scouts?.[0];
		expect(one?.kind).toBe('enforcer');
		const p = run.foot!.position;
		const way = Math.atan2(p.x - one!.position.x, p.z - one!.position.z);
		expect(Math.cos(way - one!.heading)).toBeLessThan(-0.9);
	});

	it('or goes down that far off on the first step, once, for its defeat blast (#4295)', () => {
		expect(pickShotEnforcer('?shotenforcer=45,down')).toEqual(stage(45, 'down'));
		const rules = rulesFor('');
		let run = startRun(rules, from(stage(45, 'down')));
		const downs: { at: Vec3; frame: number }[] = [];
		for (let frame = 0; frame < 120; frame++) {
			const step = stepRun(run, hands(), rules);
			for (const at of step.scouts?.enforcerDown ?? []) downs.push({ at, frame });
			run = step.run;
		}
		expect(downs).toHaveLength(1);
		expect(downs[0]!.frame).toBe(0);
		expect(apart(downs[0]!.at, { x: -45, z: 0 })).toBeLessThan(0.5);
	});
});

it('`?shotenforcer=N,gas` has its beam set off a gas station, with Scouts in among the pumps (#4345)', () => {
	expect(pickShotEnforcer('?shotenforcer=30,gas')).toEqual(stage(30, 'gas'));
	const rules = buildCityRules(dataOf(5, OPEN), code);
	let run = startRun(rules, from(stage(30, 'gas')));
	expect(run.scouts).toHaveLength(4);
	const blew: number[] = [];
	for (let t = 0; t < 60 * 2; t++) {
		const step = stepRun(run, hands(), rules);
		blew.push(...(step.pumps?.blew ?? []));
		run = step.run;
	}
	expect(blew).toHaveLength(2);
	expect(run.scouts!.filter((s) => !s.kind && s.health.left > 0)).toEqual([]);
	expect(run.death.mia).toBeFalsy();
});

it('the town’s rules bring the Enforcer by default, and leave it out with ?bigger=off (#3426, #3745)', () => {
	expect(rulesFor('').scouts!.enforcers).toBeDefined();
	expect(rulesFor('&bigger=waves').scouts!.enforcers).toBeDefined();
	expect(rulesFor('&bigger=enforcer').scouts!.enforcers).toBeDefined();
	expect(rulesFor('&bigger=off').scouts!.enforcers).toBeUndefined();
});
