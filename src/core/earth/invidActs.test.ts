// What the Scouts did in a step, told for the ear (#3433), off real runs of the town.
import { describe, expect, it } from 'vitest';
import { code, hands } from '../players/hands.checks';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { applyHit, stepRun, type Run } from '../run';
import { invidActs, type InvidAct } from './invidActs';
import { SCOUT, scoutAt } from './scout';
import { dataOf, townOf } from './scout.checks';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rules = buildCityRules(dataOf(5, OPEN), code, { sim });
const STAND = hands();
const met = (off = 35): Run => ({
	...placePilot(
		startRun(rules, { from: 'deck', speed: 0, stages: [] }),
		rules,
		{ x: -20, y: 0, z: 0 },
		0
	),
	scouts: [scoutAt(world, { x: -20 - off, z: 0 }, Math.PI / 2)]
});

function play(run: Run, ticks: number) {
	const told: { t: number; act: InvidAct }[] = [];
	const steps: number[] = [];
	for (let t = 0; t < ticks && !run.death.mia; t++) {
		const step = stepRun(run, STAND, rules);
		for (const act of step.invidActs ?? []) told.push({ t, act });
		if (step.scouts?.steps) steps.push(t);
		run = step.run;
	}
	return { told, steps, run };
}

describe('what a Scout did, for the ear (#3433)', () => {
	it('tells it walking, noticing you and striking, each once and in that order', () => {
		const { told, steps, run } = play(met(), 60 * 15);
		expect(run.death.mia).toBeTruthy();
		const when = (what: string) => told.filter((x) => x.act.what === what).map((x) => x.t);
		expect(when('step')).toEqual(steps);
		expect(when('notice')).toHaveLength(1);
		const [up, down] = [when('raise').at(-1)!, when('swipe').at(-1)!];
		// The warning is as long as the claw takes to go up.
		expect(((down - up) * 1000) / 60).toBeCloseTo(SCOUT.claw.raiseMs, -2);
		expect(when('notice')[0]).toBeLessThan(up);
	});

	it('tells a hit it lives through, then its going down, once', () => {
		let run = met(60);
		const hit = (damage: number) => {
			const before = run.scouts;
			run = applyHit(run, { victim: { kind: 'scout', id: run.scouts![0]!.id }, damage }, rules).run;
			return invidActs(before, run.scouts).map((a) => a.what);
		};
		expect(hit(run.scouts![0]!.health.left / 2)).toContain('hurt');
		expect(hit(99)).toEqual([]);
		const { told } = play(run, 30);
		expect(told.map((x) => x.act.what)).toEqual(['down']);
	});

	it('leaves the bigger Invid out, and one that has only just come', () => {
		const a = scoutAt(world, { x: 0, z: 0 }, 0, 1);
		const on = { ...a, walked: a.walked + SCOUT.stride };
		expect(invidActs([a], [on]).map((x) => x.what)).toEqual(['step']);
		expect(
			invidActs([{ ...a, kind: 'soldier' as const }], [{ ...on, kind: 'soldier' as const }])
		).toEqual([]);
		expect(invidActs([], [on])).toEqual([]);
		expect(invidActs([a], [{ ...on, flight: undefined! }])).toHaveLength(1);
	});

	it('tells its thrust beginning, and its landing in place of a step', () => {
		const a = scoutAt(world, { x: 0, z: 0 }, 0, 1);
		const fly = (phase: 'swell' | 'air' | 'out') => ({
			...a,
			flight: { phase } as unknown as NonNullable<typeof a.flight>
		});
		expect(invidActs([a], [fly('swell')]).map((x) => x.what)).toEqual(['lift']);
		expect(invidActs([fly('swell')], [fly('air')])).toEqual([]);
		expect(invidActs([fly('air')], [fly('out')]).map((x) => x.what)).toEqual(['land']);
	});
});
