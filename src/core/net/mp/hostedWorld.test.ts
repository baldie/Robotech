import { describe, expect, it } from 'vitest';
import { isRulesData } from '../rules';
import { worldCitySearch, worldData } from './hostedWorld';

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
});
