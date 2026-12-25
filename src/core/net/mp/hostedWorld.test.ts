import { describe, expect, it } from 'vitest';
import { isRulesData } from '../rules';
import { WAVES } from '../../waves/waves';
import type { RunRules } from '../../run';
import { OPEN_AIR } from '../predict.checks';
import { coopRules, worldCitySearch, worldData } from './hostedWorld';

/** The rules and the city of a shared world come of its seed alone (#2434; multiplayer spec section 4.4). */
describe('what a shared world is made of (#2434)', () => {
	it('its seed decides all of it, the supplies too, on any device', () => {
		const data = worldData(7);
		expect(data.seed).toBe(7);
		expect(worldData(7)).toEqual(data);
		expect(worldData(8).supplySeed).not.toBe(data.supplySeed);
		expect(isRulesData(JSON.parse(JSON.stringify(data)))).toBe(true);
	});

	it('a page builds its city from the world’s query: its own link’s switches stay out, its Graphics come', () => {
		const q = new URLSearchParams(
			worldCitySearch('?foot=off&cityseed=3&glints=off&cityink=off&waves=on', 7)
		);
		expect(q.get('cityseed')).toBe('7');
		expect(q.has('foot')).toBe(false);
		expect(q.get('waves')).toBe('off');
		expect([q.get('glints'), q.get('cityink')]).toEqual(['off', 'off']);
	});

	it('one the Intruders come in is the same city with a way in and its waves, whatever the page’s link says (#3030)', () => {
		const data = worldData(7, true);
		expect(data.arrival).toBe(true);
		expect(new URLSearchParams(data.search).has('waves')).toBe(false);
		expect(data.supplySeed).toBe(worldData(7).supplySeed);
		expect(isRulesData(JSON.parse(JSON.stringify(data)))).toBe(true);
		const city = new URLSearchParams(worldCitySearch('?waves=off&wave=3&glints=off', 7, true));
		expect([...city].sort()).toEqual([
			['biome', 'city'],
			['cityseed', '7'],
			['glints', 'off']
		]);
	});

	it('its rules play no cut scene and never freeze on a win; the waves are single player’s (#3030)', () => {
		const rules = { ...OPEN_AIR, waves: WAVES };
		const coop = coopRules(rules);
		expect(coop).toMatchObject({ cutScenes: false, waves: { victoryMs: Infinity } });
		expect({ ...coop.waves, victoryMs: WAVES.victoryMs }).toEqual(WAVES);
		expect(coopRules(OPEN_AIR)).toBe(OPEN_AIR);
	});

	it('the beacon’s strike is no cut scene in it either, which would hold everybody (#3030)', () => {
		const beacon = { cut: {} } as unknown as NonNullable<RunRules['beacon']>;
		const coop = coopRules({ ...OPEN_AIR, waves: WAVES, beacon });
		expect(coop.beacon).toEqual({ cut: null });
	});
});
