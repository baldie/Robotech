// Directed is Earth's default Scout mind (#3734; #3511): what each `?swarm=` link puts in a run, and that the Experimental row is gone.
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, EXPERIMENTS_KEY, experimentSearch, loadExperiments } from '../experiments';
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

describe('the menu entry is gone (#3734)', () => {
	it('leaves Experimental, keeps Bigger Invid separate, and ignores any stale stored swarm pick', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'swarm')).toBeUndefined();
		expect(EXPERIMENTS.find((e) => e.param === 'bigger')).toBeDefined();
		const stored = loadExperiments(store('{"swarm":"b","bigger":"waves"}'));
		expect(stored).toEqual({ bigger: 'waves' });
		expect(pickSwarm(experimentSearch('?biome=earth', stored))).toBe('C');
	});
});

describe('what it puts in the rules', () => {
	it.each([
		['', { mind: 'B', muted: false }],
		['&swarm=', { mind: 'B', muted: false }],
		['&swarm=C', { mind: 'B', muted: false }],
		['&swarm=d', { mind: 'B', muted: false }],
		['&swarm=ab', { mind: 'B', muted: false }],
		['&swarm=shipped', { mind: 'B', muted: false }],
		['&swarm=a', { mind: 'A', muted: true }],
		['&swarm=b', { mind: 'B', muted: true }]
	])('search %j', (words, want) => {
		const { swarm } = rulesOf(words).scouts!;
		expect(swarm).toMatchObject({ ...want, weights: SWARM_TABLE.weights });
		// Nothing is told, logged or counted in play.
		expect(swarm).toMatchObject({ tells: false, orderLog: false });
		expect(swarm!.profile).toBeUndefined();
	});

	it('leaves pre-swarm Scouts only for `?swarm=current`, and puts nothing where there are no Scouts', () => {
		expect(rulesOf('').scouts!.swarm).toBeDefined();
		for (const words of ['&swarm=current', '&swarm=CURRENT'])
			expect('swarm' in rulesOf(words).scouts!, words).toBe(false);
		expect(pickSwarm('?swarm=current')).toBeNull();
		expect(swarmPlan('?swarm=current')).toBeNull();
		expect(rulesOf('&swarm=b&scout=off').scouts).toBeNull();
		expect(rulesOf('&scout=off').scouts).toBeNull();
	});

	it('falls back to pre-swarm rules on weights that are not wholly right', () => {
		const rules = rulesOf('&swarm=current');
		expect(swarmed(rules, '')).not.toBe(rules);
		expect(swarmed(rules, '?swarm=b')).not.toBe(rules);
		expect(swarmed(rules, '?swarm=current')).toBe(rules);
		expect('swarm' in swarmed(rulesOf(''), '?swarm=current').scouts!).toBe(false);
		const bent = (more: object) => ({
			...SWARM_TABLE,
			weights: { ...SWARM_TABLE.weights, ...more }
		});
		const bad = [null, {}, bent({ crowd: 9 }), bent({ more: 1 }), { ...SWARM_TABLE, version: 1 }];
		for (const word of ['', '?swarm=a', '?swarm=b', '?swarm=c'])
			for (const table of bad) expect(swarmed(rules, word, table)).toBe(rules);
		expect(Object.keys(swarmPlan('')!.table as object)).toContain('weights');
		expect(Object.keys(SWARM_TABLE.weights).sort()).toEqual([...TERMS].sort());
	});

	it('never passes a page’s `?swarm=` override into a shared world', () => {
		expect(pickSwarm('?mpworld=on&swarm=b')).toBe('B');
		for (const waves of [true, false]) {
			const search = worldCitySearch('?biome=earth&swarm=b', 7, waves);
			expect(new URLSearchParams(search).has('swarm')).toBe(false);
			expect(pickSwarm(search)).toBe('C');
		}
	});
});

describe('in a run', () => {
	const WAVE = '&at=chase&death=off&bigger=waves';

	it('default is Directed, step for step, with an unknown word as without one, and `?swarm=current` is the pre-swarm game', () => {
		const words = `${WAVE}&wave=4`;
		const directed = play(words, 240);
		expect(plain(play(`${words}&swarm=c`, 240))).toEqual(plain(directed));
		expect(plain(play(`${words}&swarm=nope`, 240))).toEqual(plain(directed));
		expect(plain(play(`${words}&swarm=b`, 0))).toEqual(plain(play(words, 0)));
		expect(plain(play(`${words}&swarm=current`, 0))).toEqual(plain(play(words, 0)));
		expect('swarm' in rulesOf(`${words}&swarm=current`).scouts!).toBe(false);
		expect(rulesOf(words).scouts!.swarm).toMatchObject({ mind: 'B', muted: false });
	});

	it.each([4, 7, 10, 13, 19])(
		'wave %i has the same Invid in every setting, all of them stepped',
		(n) => {
			const words = `${WAVE}&wave=${n}`;
			const was = begin(`${words}&swarm=current`).run.scouts!;
			for (const more of ['', '&swarm=a', '&swarm=b', '&swarm=c']) {
				const { rules, run } = begin(`${words}${more}`);
				expect(rules.scouts!.swarm).toBeDefined();
				expect(run.scouts).toEqual(was);
				let now = run;
				for (let t = 0; t < 60; t++) now = stepRun(now, hands(), rules).run;
				expect(now.scouts!.map((s) => s.kind)).toEqual(was.map((s) => s.kind));
			}
		}
	);

	it('goes the same way twice from one link', () => {
		for (const more of ['', '&swarm=current', '&swarm=a', '&swarm=b', '&swarm=c']) {
			const words = `&shotswarm=x${more}`;
			expect(plain(play(words, 240))).toEqual(plain(play(words, 240)));
		}
	});
});
