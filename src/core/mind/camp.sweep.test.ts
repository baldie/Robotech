import { describe, expect, it } from 'vitest';
import { camp } from './camp.checks';
import { netFromFile, type NetFile } from './net';
import file from './regult-mind.json';

const net = netFromFile(file as NetFile);

/**
 * The issue's table (#697): the learned Regult, five simulated minutes in
 * cities 7, 3 and 11, the pilot hidden indoors 900 to 1,800 m off. Before the
 * fix it covered 5 to 11 of the 150 m cells, sat up to 133 s in one spot and
 * fired about 1,400 rounds at nothing. Now, with nothing to go on, the rules'
 * roam walks it (core/mind/learned): what it fires is their havoc spells.
 */
describe('the learned Regult with the player absent, five minutes (#697)', () => {
	for (const city of [7, 3, 11])
		it(`spreads itself over city ${city} instead of camping`, () => {
			const c = camp(city, 5, net);
			expect(c.cells).toBeGreaterThanOrEqual(15);
			expect(c.dwellMs).toBeLessThan(20000);
			expect(c.reach).toBeGreaterThan(300);
			expect(c.rounds).toBeLessThan(750);
			expect(c.mindShare).toBeLessThan(0.05);
		});
});

/** The same table for the standard Regult (#898): the Glaug's mind, the rules roam, no learned net. */
describe('the Regult on the Glaug’s mind with the player absent, five minutes (#898)', () => {
	for (const city of [7, 3, 11])
		it(`spreads itself over city ${city} instead of camping`, () => {
			const c = camp(city, 5, null);
			expect(c.cells).toBeGreaterThanOrEqual(15);
			expect(c.dwellMs).toBeLessThan(20000);
			expect(c.reach).toBeGreaterThan(300);
			expect(c.rounds).toBeLessThan(750);
			expect(c.mindShare).toBe(0);
		});
});
