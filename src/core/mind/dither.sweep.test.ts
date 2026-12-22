import { describe, expect, it } from 'vitest';
import { dither, PER_SECOND, WORST_SECOND } from './dither.checks';
import { netFromFile, type NetFile } from './net';
import file from './regult-mind.json';

const net = netFromFile(file as NetFile);

/**
 * The twitch (#790) over three simulated minutes, the pilot on foot and the
 * Veritech, in six cities. Before the fix: 1 to 6 reversals a second on
 * average, and 9 to 11 in the worst second (one each decision).
 */
describe('the learned Regult does not twitch, three minutes (#790)', () => {
	for (const kind of ['pilot', 'veritech'] as const)
		for (const city of [1, 2, 3, 5, 7, 11])
			it(`hunting the ${kind} in city ${city}`, () => {
				const d = dither(city, kind, 180, net);
				expect(d.mindShare).toBeGreaterThan(0.1);
				expect(d.worstSecond).toBeLessThanOrEqual(WORST_SECOND);
				expect(d.perSecond).toBeLessThan(PER_SECOND);
			});
});

/** The same sweep for the standard Regult (#898): the Glaug's mind, the rules roam, no learned net. */
describe('the Regult on the Glaug’s mind does not twitch, three minutes (#898)', () => {
	for (const kind of ['pilot', 'veritech'] as const)
		for (const city of [1, 2, 3, 5, 7, 11])
			it(`hunting the ${kind} in city ${city}`, () => {
				const d = dither(city, kind, 180, null);
				expect(d.worstSecond).toBeLessThanOrEqual(WORST_SECOND);
				expect(d.perSecond).toBeLessThan(PER_SECOND);
			});
});
