// Continue to next level (#2907): from the Victory screen to Earth, the score with you.
import { describe, expect, it } from 'vitest';
import { pickBiome, pickCitySeed } from '../city/pick';
import { citySim } from '../city/simCity';
import { TIERS } from '../combat/damage';
import { pickOpening, wavesOnEarth } from '../earth/invidWaves';
import { experimentSearch, EXPERIMENTS, loadExperiments } from '../experiments';
import { introEnabled } from '../intro/launch';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { isRunStart, startRun, type RunStart } from '../net/start';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunRules } from '../run';
import { scoreOf } from '../score/score';
import { cleanSpeedrunLink } from '../score/speedrun';
import { canGoAgain } from '../waves/waves';
import {
	canMark,
	carriedOf,
	clearForTitle,
	consumeContinue,
	CONTINUE_KEY,
	continueSearch,
	isCarried,
	markContinue,
	nextBiome,
	titleReturnUrl,
	type Carried
} from './continue';

const DECK: RunStart = { from: 'deck', speed: 0, stages: [] };
const WON: Carried = { kills: 6, worth: 6 * TIERS.grunt + 20, ms: 240_000 };

function rulesFor(search: string, arrival: boolean): RunRules {
	const data = cityRulesData(search, { seed: 5, lowPower: false, arrival });
	return buildCityRules(data, code, {
		sim: citySim(search, 5, { lowPower: false, graze: data.graze })
	});
}

function store(kept: Record<string, string> = {}) {
	return {
		kept,
		getItem: (k: string) => kept[k] ?? null,
		setItem: (k: string, v: string) => void (kept[k] = v),
		removeItem: (k: string) => void delete kept[k]
	};
}
const blocked = {
	getItem: () => {
		throw new Error('SecurityError');
	},
	setItem: () => {
		throw new Error('SecurityError');
	},
	removeItem: () => {
		throw new Error('SecurityError');
	}
};

describe('whether there is a next level (#2907)', () => {
	it('is Earth from Macross City for every single-player run; nowhere with storage blocked, in a shared world, or from Earth (#3413)', () => {
		// The page that flew the space chase stays the space page once it is in the city.
		for (const from of ['space', 'city'] as const) {
			expect(nextBiome({ canLeave: canMark(store()), from, shared: false })).toBe('earth');
			expect(nextBiome({ canLeave: canMark(blocked), from, shared: false })).toBeNull();
			expect(nextBiome({ canLeave: canMark(null), from, shared: false })).toBeNull();
			expect(nextBiome({ canLeave: true, from, shared: true })).toBeNull();
		}
		expect(nextBiome({ canLeave: true, from: 'earth', shared: false })).toBeNull();
	});

	it('asks whether a mark can be left without leaving one', () => {
		const s = store({ 'robotech.skipIntro': '1' });
		expect(canMark(s)).toBe(true);
		expect(s.kept).toEqual({ 'robotech.skipIntro': '1' });
	});

	it('has no switch: an old link or stored pick still works and does nothing (#3413)', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'toearth' || e.issue === 2907)).toBe(false);
		const stored = loadExperiments(store({ 'robotech.experiments': '{"toearth":"on"}' }));
		expect(experimentSearch('?cityseed=7', stored)).toBe('?cityseed=7');
		for (const old of ['?toearth=on', '?toearth=off']) {
			expect(pickBiome(old), old).toBe(pickBiome(''));
			expect(cleanSpeedrunLink(old), old).toBe(true);
			expect(pickOpening(continueSearch(old)), old).toEqual(pickOpening(continueSearch('')));
		}
	});
});

describe('the hand-off over the reload (#2907)', () => {
	it('is read once: a later plain reload is a new run, where one starts today', () => {
		const s = store();
		expect(markContinue(s, WON)).toBe(true);
		expect(consumeContinue(s)).toEqual(WON);
		expect(s.kept).toEqual({});
		expect(consumeContinue(s)).toBeNull();
		// Where storage is blocked nothing throws, and it says it could not be left.
		expect(markContinue(blocked, WON)).toBe(false);
		expect(markContinue(null, WON)).toBe(false);
		expect(consumeContinue(blocked)).toBeNull();
		expect(consumeContinue(null)).toBeNull();
	});

	it('still goes to Earth on a damaged score, with none: the first paint has already cleared the title', () => {
		for (const bad of ['', '{nope', 'null', '{"kills":-1,"worth":0,"ms":0}'])
			expect(consumeContinue(store({ [CONTINUE_KEY]: bad })), bad).toEqual({
				kills: 0,
				worth: 0,
				ms: 0
			});
	});

	it('boots into the opening behind the mesa, whatever start the link named, and keeps its other words (#2913)', () => {
		for (const link of [
			'',
			'?biome=city&at=chase&wave=won&cityseed=7',
			'?intro=1&cityseed=7',
			'?biome=city&interior=3&shotkills=5'
		]) {
			const search = continueSearch(link);
			expect(pickBiome(search), link).toBe('earth');
			expect(new URLSearchParams(search).get('at'), link).toBe('opening');
			expect(wavesOnEarth(search), link).toBe(true);
			expect(introEnabled(search), link).toBe(false);
			expect(pickOpening(search), link).toEqual({ index: 0, lull: false });
			expect(search, link).not.toMatch(/wave|interior|shot/);
			if (link.includes('cityseed')) expect(pickCitySeed(search, () => 0)).toBe(7);
		}
	});

	it('builds a clean title URL stripping biome and staging words, and clears session marks (#3411)', () => {
		expect(titleReturnUrl('/', '')).toBe('/');
		expect(titleReturnUrl('/', '?biome=earth&at=chase&wave=won&intro=0')).toBe('/');
		expect(titleReturnUrl('/game/', '?biome=earth&at=opening&scores=off&toearth=on')).toBe(
			'/game/?scores=off&toearth=on'
		);
		const s = store({ [CONTINUE_KEY]: '{}', 'robotech.skipIntro': '1' });
		clearForTitle(s);
		expect(s.getItem(CONTINUE_KEY)).toBeNull();
		expect(s.getItem('robotech.skipIntro')).toBeNull();
	});
});

describe('the score comes with you (#2907, #1590)', () => {
	it('is the won run’s, as it stands on the Victory screen', () => {
		const rules = rulesFor('?biome=city&cityseed=5&at=chase&wave=won', true);
		let run = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'tally', kills: 6 }]
		});
		for (let t = 0; t < 400 && !canGoAgain(run.waves, rules.waves); t++)
			run = stepRun(run, hands(), rules).run;
		expect(canGoAgain(run.waves, rules.waves)).toBe(true);
		expect(carriedOf(run)).toEqual({
			kills: run.waves!.kills,
			worth: run.waves!.worth,
			ms: run.clock
		});
		expect(run.waves!.kills).toBeGreaterThanOrEqual(6);
	});

	it('is counted on from on Earth: its kills, their worth and its time, in the run over', () => {
		const rules = rulesFor('?biome=earth&cityseed=5&at=chase', false);
		const fresh = startRun(rules, DECK);
		const run = startRun(rules, { ...DECK, carried: WON });
		// Nothing else about the start is any different.
		expect(run).toEqual({
			...fresh,
			waves: { ...fresh.waves, kills: WON.kills, worth: WON.worth, beforeMs: WON.ms }
		});
		const end = (r: Run) =>
			stepRun(applyHit(r, { victim: { kind: 'pilot' }, damage: 1 }, rules).run, hands(), rules)
				.over!;
		const over = end(run);
		const ms = end(fresh).ms + WON.ms;
		expect(over).toMatchObject({ kills: WON.kills, worth: WON.worth, ms, wave: 1 });
		expect(over.score).toBe(scoreOf({ kills: WON.kills, worth: WON.worth, ms }));
	});

	it('is plain data at the wire, and a wrong one is refused', () => {
		const start = { ...DECK, carried: WON };
		expect(isRunStart(JSON.parse(JSON.stringify(start)))).toBe(true);
		expect(isCarried(WON)).toBe(true);
		for (const carried of [
			null,
			{},
			{ ...WON, kills: 1.5 },
			{ ...WON, kills: -1 },
			{ ...WON, worth: -1 },
			{ ...WON, ms: Infinity }
		])
			expect(isRunStart({ ...DECK, carried }), JSON.stringify(carried)).toBe(false);
	});
});
