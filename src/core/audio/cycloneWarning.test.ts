import { describe, expect, it } from 'vitest';
import { CYCLONE_WARNING, warningParts, warningSeconds, type WarningPart } from './cycloneWarning';

describe("the Cyclone's warnings (#3462)", () => {
	it('answers core alone: its tank nearly empty, or its last blow but one', () => {
		expect(warningParts({ cells: { low: true } })).toEqual(CYCLONE_WARNING.low);
		expect(warningParts({ armour: { hurt: true, last: true } })).toEqual(CYCLONE_WARNING.hurt);
		expect(warningParts({})).toEqual([]);
		expect(warningParts({ cells: { dry: true }, armour: { hurt: true } })).toEqual([]);
	});

	it('is about a second long, each of them', () => {
		for (const parts of Object.values<readonly WarningPart[]>(CYCLONE_WARNING)) {
			const ends = Math.max(...parts.map((p) => p.delayS + warningSeconds(p)));
			expect(ends).toBeGreaterThan(0.7);
			expect(ends).toBeLessThan(1.3);
		}
	});
});
