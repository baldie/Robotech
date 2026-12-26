// The first steps taken behind the loading card and thrown away (#3180): nothing of them is left.
import { describe, expect, it, vi } from 'vitest';
import { startCard } from './biomeCard/card';
import { cityRulesData } from './net';
import { buildCityRules } from './net/cityRules';
import { startRun, type RunStart } from './net/start';
import * as onFoot from './onfoot';
import { code, hands } from './players/stepWorld.checks';
import { REHEARSED_STEPS, rehearse } from './rehearse';
import { stepRun, type Run, type RunRules } from './run';

/** Rules on a city of their own, so nothing one run does can reach the other. */
const rulesFor = (search: string): RunRules =>
	buildCityRules(cityRulesData(search, { seed: 5, lowPower: false, arrival: true }), code);
const cities = new Map<string, readonly [fresh: RunRules, used: RunRules]>();
/** Two of the same city, made once a file: one nothing is ever rehearsed in, one where it is. */
function pairOf(search: string) {
	let pair = cities.get(search);
	if (!pair) cities.set(search, (pair = [rulesFor(search), rulesFor(search)]));
	return pair;
}
const carded = (rules: RunRules, start: RunStart): Run => ({
	...startRun(rules, start),
	card: startCard()
});
/** The gun going and the stick over, so foes, rounds and the street all have something to do. */
const BUSY = hands({
	intent: () => ({ pitch: 0.2, yaw: 0.1, roll: 0.3, throttle: 1, boost: true }),
	fire: () => true,
	foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true })
});
/** `run` through its card and on for `ticks`, each step as plain text. */
function play(run: Run, rules: RunRules, ticks: number): string[] {
	run = { ...run, card: { ...run.card!, shown: true } };
	const seen: string[] = [];
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, BUSY, rules);
		run = step.run;
		if (!step.held) seen.push(JSON.stringify(step));
	}
	return seen;
}

const STARTS: readonly [string, string, RunStart][] = [
	['the city, flying', '?cityseed=5', { from: 'chase', speed: 150, stages: [] }],
	['the deck', '?cityseed=5', { from: 'deck', speed: 0, stages: [] }],
	['the arrival', '?cityseed=5', { from: 'arrival', speed: 150, stages: [] }],
	['Earth, chased in', '?biome=earth&cityseed=5&at=chase', { from: 'deck', speed: 0, stages: [] }]
];

describe('the steps rehearsed behind the loading card (#3180)', () => {
	it.each(STARTS)('leave a run from %s exactly as one never rehearsed', (_, search, start) => {
		const [fresh, used] = pairOf(search);
		const run = carded(used, start);
		const before = JSON.stringify(run);
		rehearse(run, used);
		expect(JSON.stringify(run)).toBe(before);
		const played = play(run, used, 300);
		expect(played.length).toBeGreaterThan(100);
		const plain = play(carded(fresh, start), fresh, 300);
		expect(played.findIndex((s, k) => s !== plain[k])).toBe(-1);
		expect(played).toHaveLength(plain.length);
	});

	it('are real steps of the run, and only while the card holds it', () => {
		const [, search, start] = STARTS[0]!;
		const [, rules] = pairOf(search);
		const run = carded(rules, start);
		const stand = vi.spyOn(rules.street!, 'stand');
		rehearse({ ...run, card: { ...startCard(), phase: 'open' } }, rules);
		expect(stand).not.toHaveBeenCalled();
		rehearse(run, rules);
		expect(stand.mock.calls.length).toBeGreaterThanOrEqual(REHEARSED_STEPS);
	});
});
