import { describe, expect, it } from 'vitest';
import { METAL_SPARKS, pickMetalSparks, rampAt, sparkPool } from './metalSparks';

describe('pickMetalSparks (#2175)', () => {
	it('is off by default and takes each use', () => {
		expect(pickMetalSparks('')).toBe('off');
		expect(pickMetalSparks('?metalsparks=nonsense')).toBe('off');
		expect(pickMetalSparks('?metalsparks=scrapes')).toBe('scrapes');
		expect(pickMetalSparks('?metalsparks=LIGHTS')).toBe('lights');
		expect(pickMetalSparks('?biome=city&metalsparks=both')).toBe('both');
	});
});

describe('the ported ramp (#2175)', () => {
	it('runs white-yellow to orange to a red faded out, as the kit', () => {
		const near = (a: number[], b: readonly number[]) =>
			a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));
		near(rampAt(0), METAL_SPARKS.ramp[0]);
		near(rampAt(0.5), METAL_SPARKS.ramp[1]);
		near(rampAt(1), METAL_SPARKS.ramp[2]);
		expect(rampAt(0.25)[1]).toBeCloseTo((0.98 + 0.7) / 2);
		expect(rampAt(2)[3]).toBe(0);
	});

	it('holds a burst and a long scrape in its pool, half on low power', () => {
		const scrape = METAL_SPARKS.scrape;
		const scrapeLive = scrape.most * scrape.life * 1.25;
		expect(sparkPool(false)).toBeGreaterThanOrEqual(METAL_SPARKS.amount + scrapeLive);
		expect(sparkPool(true)).toBe(sparkPool(false) / 2);
	});
});
