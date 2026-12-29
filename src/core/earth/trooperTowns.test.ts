// The Shock Trooper comes up through soft ground, stays mostly above ground walking, and flies longer gaps (#3425, #3732): one town. ./trooperTowns.sweep has more.
import { expect, it } from 'vitest';
import { hunted } from './trooperTowns.checks';

it('comes up through soft ground alone, warned of twice, spends most of its time walking, and flies long gaps (town 5)', () => {
	const { came, wrong, upShare, walkShare, flew, under } = hunted(5, 5);
	expect(wrong).toEqual([]);
	expect(came).toBeGreaterThanOrEqual(2);
	expect(upShare).toBeGreaterThan(0.65);
	expect(walkShare).toBeGreaterThan(0.5);
	expect(flew).toBeGreaterThanOrEqual(1);
	expect(under).toBeLessThan(20);
});
