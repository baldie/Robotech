import { expect, it } from 'vitest';
import { HUM, looseShare } from './cycloneHum';

it('a cracked cell hums as loud as the engine beside it, less further off, and not at all past its end (#2900)', () => {
	expect([looseShare(0), looseShare(HUM.loose.near)]).toEqual([1, 1]);
	expect(looseShare(20)).toBeLessThan(0.3);
	expect(looseShare(20)).toBeGreaterThan(looseShare(60));
	expect(looseShare(60)).toBeGreaterThan(0);
	expect(looseShare(HUM.loose.far)).toBe(0);
});
