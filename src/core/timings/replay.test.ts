// Playing a run again from what a session says of it (Mach's correction 8,
// #3864): the city's seed and the supply seed, in the link.
import { describe, expect, it } from 'vitest';
import { pickSupplyDraw, supplySeedStart, supplyVisit } from '../city/supplies';
import { pickCitySeed } from '../city/pick';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData } from '../net/rules';
import { startRun } from '../net/start';
import { part } from './part.fixture';
import { replayLink } from './replay';

const PLAYED = '?biome=city&at=chase';
const rulesOf = (search: string, seed: number, supplySeed: number) =>
	buildCityRules(cityRulesData(search, { seed, lowPower: false, arrival: true, supplySeed }), null);

describe('a run played again from a session (Mach, #3864)', () => {
	it('lays out the same supplies and raid, for a retry in the second city of the visit', () => {
		// As he played it: nothing pinned, the page's second city, the second run in it.
		const seed = 812_345;
		const supplySeed = supplyVisit(3_999_999_999, 1);
		const rules = rulesOf(PLAYED, seed, supplySeed);
		const first = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		const draw = first.draw ?? 0;
		expect(draw).toBeGreaterThan(0);
		const played = startRun(rules, { from: 'chase', speed: 150, stages: [], draw });
		expect(played.supplies).not.toEqual(first.supplies);

		const link = replayLink(part({ seed, options: ['biome=city', 'at=chase'] }), {
			place: 'city',
			supply: { seed: supplySeed, draw }
		});
		expect(link).not.toBeNull();
		// As a page opened on the link reads it.
		const citySeed = pickCitySeed(link!, () => -1);
		expect(citySeed).toBe(seed);
		const again = startRun(rulesOf(link!, citySeed, supplyVisit(supplySeedStart(link!), 0)), {
			from: 'chase',
			speed: 150,
			stages: [],
			draw: pickSupplyDraw(link!)
		});
		expect(again.supplies).toEqual(played.supplies);
		expect(again.raid).toEqual(played.raid);
		expect(again.draw).toBe(played.draw);
	});

	it('keeps his other options, puts the seeds over his own, and leaves out what was hidden', () => {
		const at = { place: 'city', supply: { seed: 9, draw: 0 } } as const;
		const options = [
			'shadows=off',
			'cityseed=5',
			'supplyseed=7',
			'supplydraw=3',
			'mpserver=hidden'
		];
		expect(replayLink(part({ seed: 77, options }), at)).toBe(
			'?shadows=off&cityseed=77&supplyseed=9'
		);
	});

	it('goes to Earth when he had played on into it, which no option says', () => {
		const at = { place: 'earth', supply: { seed: 9, draw: 2 } } as const;
		expect(replayLink(part({ seed: 77, options: [] }), at)).toBe(
			'?biome=earth&at=opening&cityseed=77&supplyseed=9&supplydraw=2'
		);
		expect(replayLink(part({ seed: 77, options: ['biome=earth', 'at=yard'] }), at)).toBe(
			'?biome=earth&at=yard&cityseed=77&supplyseed=9&supplydraw=2'
		);
	});

	it('has none for a shared world, for space, or for a part from before the supply seed was sent', () => {
		expect(replayLink(part({ seed: 77 }), { place: 'city', supply: null })).toBeNull();
		expect(replayLink(part({ seed: 77 }), { place: 'city' })).toBeNull();
		expect(
			replayLink(part({ seed: null }), { place: 'city', supply: { seed: 9, draw: 0 } })
		).toBeNull();
	});
});
