// The Shock Trooper comes up through nothing hard, never close and never unwarned (#3425): one town. ./trooperTowns.sweep has more.
import { expect, it } from 'vitest';
import { hunted } from './trooperTowns.checks';

it('comes up through soft ground alone, warned of twice, 15 m off or more (town 5)', () => {
	const { came, wrong } = hunted(5, 5);
	expect(wrong).toEqual([]);
	expect(came).toBeGreaterThan(4);
});
