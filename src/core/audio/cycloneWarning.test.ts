import { describe, expect, it } from 'vitest';
import { CYCLONE_WARNING, warningParts } from './cycloneWarning';

describe("the Cyclone's badly-hurt warning (#3462)", () => {
	it('answers core alone: the last blow but one', () => {
		expect(warningParts({ armour: { hurt: true, last: true } })).toEqual(CYCLONE_WARNING.hurt);
		expect(warningParts({ armour: { hurt: true } })).toEqual([]);
		expect(warningParts({})).toEqual([]);
	});

	it('is about a second long', () => {
		const ends = Math.max(...CYCLONE_WARNING.hurt.map((p) => p.delayS + p.take));
		expect(ends).toBeGreaterThan(0.7);
		expect(ends).toBeLessThan(1.3);
	});

	it('is the only one: a tank running low has no sound (#3737)', () => {
		expect(Object.keys(CYCLONE_WARNING)).toEqual(['hurt']);
	});
});
