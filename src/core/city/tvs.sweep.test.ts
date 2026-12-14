import { describe, expect, it } from 'vitest';
import { countTvs, type TvSample } from './tvs.checks';

/**
 * tvs.test.ts's commonness check over many cities (#1139, #472): twelve seeds,
 * every twelfth building, all its floors. Its TVs before #1139, all in break
 * rooms, measured once with the extras off. 3707 until every high-rise took a
 * double-height lobby (#1095): the storey it leaves out had break rooms.
 */
const MANY: TvSample = { seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], stride: 12 };
const MANY_BEFORE = 3505;

describe('TVs left on, how common (#1139), over many cities', () => {
	it(
		'is 1.5x as common as the break rooms alone, which keep theirs, one TV to a room',
		{ timeout: 120_000 },
		() => {
			const { total, inBreakRooms, doubled } = countTvs(MANY);
			expect(inBreakRooms).toBe(MANY_BEFORE);
			expect(total / MANY_BEFORE).toBeGreaterThanOrEqual(1.4);
			expect(total / MANY_BEFORE).toBeLessThanOrEqual(1.6);
			expect(doubled).toEqual([]);
		}
	);
});
