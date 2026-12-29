// Options > Experimental > Invid swarm (#3511): what each setting puts in a run, and that Current puts in nothing.
import { describe, expect, it } from 'vitest';
import {
	EXPERIMENTS,
	EXPERIMENTS_KEY,
	experimentSearch,
	experimentState,
	loadExperiments,
	needsReload
} from '../experiments';
import { buildCityRules } from '../net/cityRules';
import { worldCitySearch } from '../net/mp/hostedWorld';
import { startRun } from '../net/start';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunRules } from '../run';
import { TERMS } from './instincts';
import { dataOf, townOf } from './scout.checks';
import { pickSwarm, SWARM_TABLE, swarmed, swarmPlan } from './swarmOption';

const { sim } = townOf(5);
const rulesOf = (words: string): RunRules => buildCityRules(dataOf(5, words), code, { sim });
const entry = EXPERIMENTS.find((e) => e.param === 'swarm');
/** `words`' own run and rules, afresh: a town keeps what was broken in it. */
const begin = (words: string) => {
	const rules = rulesOf(words);
	return { rules, run: startRun(rules, { from: 'deck', speed: 0, stages: [] }) };
};
function play(words: string, ticks: number): Run {
	const { rules, run } = begin(words);
	let now = run;
	for (let t = 0; t < ticks; t++) now = stepRun(now, hands(), rules).run;
	return now;
}
const plain = (run: Run) => JSON.parse(JSON.stringify(run)) as unknown;
const store = (value: string) => ({
	getItem: (key: string) => (key === EXPERIMENTS_KEY ? value : null),
	setItem: () => undefined
});

describe('the menu entry', () => {
	it('is one choice in Experimental, Current first', () => {
		expect(entry).toBeDefined();
		expect(entry!.label).toBe('Invid swarm');
		expect(entry!.options).toEqual([
			{ value: null, label: 'Current' },
			{ value: 'a', label: 'A · Independent' },
			{ value: 'b', label: 'B · Neighbors' },
			{ value: 'c', label: 'C · Directed' }
		]);
		const params = EXPERIMENTS.map((e) => e.param);
		expect(params).toContain('swarm');
		expect(params).not.toContain('bigger');
	});

	it('names the weights that are really in force, and never calls them learned', () => {
		expect(entry?.about ?? '').toContain(`"${SWARM_TABLE.id}"`);
		expect(entry!.about).toMatch(/set by hand, not learned/);
		expect(entry!.about).toMatch(/A and B do not hear/);
	});

	it('is stored, waits for a reload, and gives way to the link', () => {
		const stored = loadExperiments(store('{"swarm":"b"}'));
		expect(stored).toEqual({ swarm: 'b' });
		expect(needsReload('', {}, stored)).toBe(true);
		expect(needsReload('?swarm=c', {}, stored)).toBe(false);
		expect(pickSwarm(experimentSearch('?biome=earth', stored))).toBe('B');
		expect(pickSwarm(experimentSearch('?biome=earth&swarm=c', stored))).toBe('C');
		expect(pickSwarm(experimentSearch('?biome=earth&swarm=current', stored))).toBeNull();
		expect(experimentState(entry!, '?swarm=c', stored)).toEqual({ index: 3, link: '?swarm=c' });
		expect(loadExperiments(store('{"swarm":"learned"}'))).toEqual({});
	});
});

describe('what it puts in the rules', () => {
	it.each([
		['a', { mind: 'A', muted: true }],
		['b', { mind: 'B', muted: true }],
		['C', { mind: 'B', muted: false }]
	])('?swarm=%s', (word, want) => {
		const { swarm } = rulesOf(`&swarm=${word}`).scouts!;
		expect(swarm).toMatchObject({ ...want, weights: SWARM_TABLE.weights });
		// Nothing is told, logged or counted in play.
		expect(swarm).toMatchObject({ tells: false, orderLog: false });
		expect(swarm!.profile).toBeUndefined();
	});

	it('is nothing at all for Current, a word nobody knows, and any place with no Scouts', () => {
		expect(rulesOf('&swarm=b').scouts!.swarm).toBeDefined();
		for (const words of [
			'',
			'&swarm=',
			'&swarm=current',
			'&swarm=d',
			'&swarm=ab',
			'&swarm=shipped'
		])
			expect('swarm' in rulesOf(words).scouts!, words).toBe(false);
		expect(rulesOf('&swarm=b&scout=off').scouts).toBeNull();
	});

	it('falls back to Current, the very same rules, on weights that are not wholly right', () => {
		const rules = rulesOf('');
		expect(swarmed(rules, '?swarm=b')).not.toBe(rules);
		const bent = (more: object) => ({
			...SWARM_TABLE,
			weights: { ...SWARM_TABLE.weights, ...more }
		});
		const bad = [null, {}, bent({ crowd: 9 }), bent({ more: 1 }), { ...SWARM_TABLE, version: 1 }];
		for (const word of ['a', 'b', 'c'])
			for (const table of bad) expect(swarmed(rules, `?swarm=${word}`, table)).toBe(rules);
		expect(Object.keys(swarmPlan('?swarm=b')!.table as object)).toContain('weights');
		expect(Object.keys(SWARM_TABLE.weights).sort()).toEqual([...TERMS].sort());
	});

	it('never reaches a shared world, which is made of its seed alone', () => {
		expect(pickSwarm('?mpworld=on&swarm=b')).toBe('B');
		for (const waves of [true, false])
			expect(pickSwarm(worldCitySearch('?biome=earth&swarm=b', 7, waves))).toBeNull();
	});
});

describe('in a run', () => {
	const WAVE = '&at=chase&death=off&bigger=waves';

	it('Current is the shipped game, step for step, with a word nobody knows as without one', () => {
		const words = `${WAVE}&wave=4`;
		const was = play(words, 240);
		expect(plain(play(`${words}&swarm=b`, 0))).toEqual(plain(play(words, 0)));
		expect(plain(play(`${words}&swarm=nope`, 240))).toEqual(plain(was));
		expect(rulesOf(`${words}&swarm=b`).scouts!.swarm).toBeDefined();
	});

	it.each([4, 7, 10, 13, 19])(
		'wave %i has the same Invid in every setting, all of them stepped',
		(n) => {
			const words = `${WAVE}&wave=${n}`;
			const was = begin(words).run.scouts!;
			for (const word of ['a', 'b', 'c']) {
				const { rules, run } = begin(`${words}&swarm=${word}`);
				expect(rules.scouts!.swarm).toBeDefined();
				expect(run.scouts).toEqual(was);
				let now = run;
				for (let t = 0; t < 60; t++) now = stepRun(now, hands(), rules).run;
				expect(now.scouts!.map((s) => s.kind)).toEqual(was.map((s) => s.kind));
			}
		}
	);

	it('goes the same way twice from one link', () => {
		for (const word of ['a', 'b', 'c']) {
			const words = `&shotswarm=x&swarm=${word}`;
			expect(rulesOf(words).scouts!.swarm).toBeDefined();
			expect(plain(play(words, 240))).toEqual(plain(play(words, 240)));
		}
	});
});
