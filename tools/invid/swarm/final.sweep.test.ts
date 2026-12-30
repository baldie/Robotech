// Every script of the final split (#3513) on a development town: it comes off as laid. No test opens a final town.
import { describe, expect, it } from 'vitest';
import { casesOf, KINDS, seedsOf } from './protocol';
import { groundOf, play, siteFor } from './scenarios';
import { CROWD } from './scenarios.sites';

const g = groundOf(seedsOf('development', { purpose: 'course' }).get('development-02')!);
const theirs = (kind: string) =>
	casesOf('final', ['final-01'], [{ total: 1, leaders: 0 }]).find((c) => c.kind === kind)!;

// `decoy` takes up to 20 s on a normal CI machine and over 30 s on a slow one (#3931).
describe('the final scripts', { timeout: 120_000 }, () => {
	it.each(Object.keys(KINDS))('come off for %s', (kind) => {
		const c = theirs(kind);
		const { site } = siteFor(c, 'main', g);
		expect(site!.starts.length).toBeGreaterThanOrEqual(CROWD);
		const { row } = play(c, 'main', g);
		expect([row.outcome, row.faults]).toEqual(['played', []]);
	});

	it('shut the way behind the quarry, and only then', () => {
		const { site } = siteFor(theirs('blocked'), 'main', g);
		const { shuts, starts, player, ends } = site!;
		const over = g.town.plugged(shuts!.rect);
		expect(g.town.ground.straight(player, ends!)).toBe(true);
		expect(over.straight(player, ends!)).toBe(false);
		for (const o of starts) expect(over.way(o, ends!).length).toBeGreaterThan(1);
	});
});
