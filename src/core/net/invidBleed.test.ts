// The Invid bleeding in a run's rules, its steps and its start (#3236): what
// core/net and core/run wire up. What bleeds and how it limps is core/earth/bleed's tests.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { pickInvidBleed } from '../earth/bleed';
import { pickShotBleed } from '../earth/bleedPose';
import { dataOf, townOf } from '../earth/scout.checks';
import { placePilot } from '../onfoot/placePilot';
import { stepEvents } from '../players/events';
import { code, hands } from '../players/stepWorld.checks';
import { applyHit, stepRun, type Run, type RunRules, type RunStep } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

const { sim } = townOf(5);
const rulesFor = (more = '') => buildCityRules(dataOf(5, more), code, { sim });
const from = (...stages: RunStart['stages']): RunStart => ({ from: 'deck', speed: 0, stages });
const begin = (rules: RunRules, ...stages: RunStart['stages']) =>
	placePilot(startRun(rules, from(...stages)), rules, { x: 180, y: 0, z: 100 }, 0);
const play = (run: Run, rules: RunRules, ticks: number): RunStep[] => {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, hands(), rules));
	return steps;
};

describe('the Invid bleeding in a run (#3236)', () => {
	it('is only with the toggle on', () => {
		const [on, off] = [rulesFor('&invidbleed=on'), rulesFor()];
		expect([on, off].map((r) => r.scouts?.world.bleeds)).toEqual([true, undefined]);
		expect(['?invidbleed=on', '', '?invidbleed=off'].map(pickInvidBleed)).toEqual([
			true,
			false,
			false
		]);
	});

	it('tells everybody what fell, and where, a step after the hit', () => {
		const rules = rulesFor('&invidbleed=on');
		const run = begin(rules);
		const victim = { kind: 'scout' as const, id: run.scouts![0]!.id };
		const hit = applyHit(run, { victim, damage: 1 }, rules).run;
		const [step] = play(hit, rules, 1);
		const at = step!.run.scouts![0]!.position;
		expect(step!.scouts?.bled).toEqual([{ kind: 'splash', at, lost: 1 }]);
		const told = stepEvents('solo', hit, step!, rules).filter((e) => e.kind === 'scouts');
		expect(JSON.parse(JSON.stringify(told))).toEqual(told);
		expect(told).toHaveLength(1);
		const dead = applyHit(run, { victim, damage: TIERS.grunt }, rules).run;
		expect(play(dead, rules, 60).flatMap((s) => s.scouts?.bled ?? [])).toHaveLength(2);
	});

	it('slows a hurt one only with it on, and without it keeps nothing on its record', () => {
		const hurt = (rules: RunRules) => {
			const run = begin(rules);
			const victim = { kind: 'scout' as const, id: run.scouts![0]!.id };
			return play(applyHit(run, { victim, damage: 4 }, rules).run, rules, 240).at(-1)!.run;
		};
		const [on, off] = [hurt(rulesFor('&invidbleed=on')), hurt(rulesFor())];
		expect(on.scouts![0]!.walked).toBeLessThan(off.scouts![0]!.walked * 0.8);
		expect(off.scouts![0]).not.toHaveProperty('bleed');
		expect(off.scouts![0]!.speed).toBeGreaterThan(5);
	});

	it('starts a run with one badly hurt and one dead, for a capture', () => {
		const stage = pickShotBleed('?shotbleed=-60:0:90');
		expect(stage).toEqual({ kind: 'bleed', x: -60, z: 0, yaw: 90 });
		expect(['', '?shotbleed=x', '?shotbleed=1:2'].map(pickShotBleed)).toEqual([null, null, null]);
		expect(isRunStart(JSON.parse(JSON.stringify(from(stage!))))).toBe(true);
		const rules = rulesFor('&invidbleed=on');
		const bled = play(begin(rules, stage!), rules, 300).flatMap((s) => s.scouts?.bled ?? []);
		expect(bled.filter((b) => b.kind === 'pool')).toHaveLength(1);
		expect(bled.filter((b) => b.kind === 'splash')).toHaveLength(2);
		expect(bled.filter((b) => b.kind === 'drip').length).toBeGreaterThan(3);
	});
});
