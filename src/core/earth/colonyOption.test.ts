// The Invid colony as one setting (#4065): the menu entry, what comes before what, and that a wrong word or table is Directed.
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, EXPERIMENTS_KEY, experimentSearch, loadExperiments } from '../experiments';
import { buildCityRules } from '../net/cityRules';
import { worldCitySearch } from '../net/mp/hostedWorld';
import { startRun } from '../net/start';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunRules } from '../run';
import { CURIOUS_REFERENCE } from './colony/curiosity';
import { colonised, pickColony } from './colonyOption';
import { dataOf, townOf } from './scout.checks';

const { sim } = townOf(5);
const rulesOf = (words: string): RunRules => buildCityRules(dataOf(5, words), code, { sim });
const store = (value: string) => ({
	getItem: (key: string) => (key === EXPERIMENTS_KEY ? value : null),
	setItem: () => undefined
});
/** `words`' own game, `ticks` on. */
function play(words: string, ticks: number): Run {
	const rules = rulesOf(words);
	let run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	for (let t = 0; t < ticks; t++) run = stepRun(run, hands(), rules).run;
	return run;
}

describe('the colony setting (#4065)', () => {
	it('is one Experimental choice, today’s Invid first, and a stale or broken pick is today’s', () => {
		const [entry, ...more] = EXPERIMENTS.filter((e) => e.param === 'colony');
		expect(more).toEqual([]);
		expect(entry).toMatchObject({ kind: 'choice', issue: 4065 });
		expect(entry!.options.map((o) => o.value)).toEqual([null, 'reference']);
		const booted = (value: string) =>
			pickColony(experimentSearch('?biome=earth', loadExperiments(store(value))));
		expect(booted('{"colony":"reference"}')).toBe('reference');
		for (const bad of ['{"colony":"evolved"}', '{"colony":1}', '{"colony":', '[]', 'null'])
			expect(booted(bad), bad).toBeNull();
	});

	it('is Directed for any word it does not know, and gives way to every `?swarm=` word there is', () => {
		const said = (words: string) => pickColony(`?biome=earth${words}`);
		for (const words of ['&colony=reference', '&colony=%20REFERENCE%20'])
			expect(said(words), words).toBe('reference');
		for (const words of ['', '&colony=', '&colony=today', '&colony=on', '&colony=toString'])
			expect(said(words), words).toBeNull();
		for (const swarm of ['current', 'a', 'b', 'c', 'C'])
			expect(said(`&colony=reference&swarm=${swarm}`), swarm).toBeNull();
		// A swarm word that says nothing is no word.
		expect(said('&colony=reference&swarm=evolved')).toBe('reference');
	});

	it('puts the evidence and the hand-set weights on Directed, and none of it anywhere else', () => {
		const today = rulesOf('').scouts!;
		const asked = rulesOf('&colony=reference').scouts!;
		expect(asked.colony?.curious).toMatchObject({
			weights: CURIOUS_REFERENCE.weights,
			tells: false
		});
		expect(asked.colony!.trials).toEqual({});
		// The Scouts' own table, their eyes for each other and their orders are Directed's.
		expect(asked.swarm).toEqual(today.swarm);
		expect(asked.swarm).toMatchObject({ mind: 'B', muted: false });
		for (const words of ['', '&colony=nope', '&colony=reference&swarm=c', '&swarm=current'])
			expect('colony' in rulesOf(words).scouts!, words).toBe(false);
		expect(rulesOf('&colony=reference&scout=off').scouts).toBeNull();
	});

	it('is Directed, whole, by a table that is not wholly right', () => {
		const rules = rulesOf('');
		const word = '?colony=reference';
		expect(colonised(rules, word)).not.toBe(rules);
		const bent = (more: object) => ({
			...CURIOUS_REFERENCE,
			weights: { ...CURIOUS_REFERENCE.weights, ...more }
		});
		for (const table of [null, {}, bent({ probe: 9 }), bent({ more: 1 })])
			expect(colonised(rules, word, table)).toBe(rules);
	});

	it('leaves the game without it as it is, and changes it with it', () => {
		const words = '&at=chase&death=off&wave=4';
		const plain = (run: Run) => JSON.stringify(run);
		const today = play(words, 180);
		for (const more of ['&colony=nope', '&colony=reference&swarm=c'])
			expect(plain(play(`${words}${more}`, 180)), more).toBe(plain(today));
		expect(today).not.toHaveProperty('colony');
		expect(play(`${words}&colony=reference`, 180).colony?.tick ?? 0).toBeGreaterThan(0);
	});

	it('is no part of a shared world, whatever a page asks', () => {
		const asked = '?biome=earth&colony=reference';
		expect(pickColony(asked)).toBe('reference');
		for (const waves of [true, false])
			expect(pickColony(worldCitySearch(asked, 7, waves))).toBeNull();
	});
});
