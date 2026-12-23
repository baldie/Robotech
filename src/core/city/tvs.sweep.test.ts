import { describe, expect, it } from 'vitest';
import { TV_EXTRA_CHANCE } from './tvs';
import { COMMON, COMMON_BEFORE, countTvs, type TvSample } from './tvs.checks';

/**
 * tvs.test.ts's commonness check over many cities (#1139, #472): twelve seeds,
 * every twelfth building, all its floors. Its TVs before #1139, all in break
 * rooms, measured once with the extras off. 3707 until every high-rise took a
 * double-height lobby (#1095): the storey it leaves out had break rooms. 3505
 * until a shop floor's back rooms took no desks and its signed fronts became
 * the shop's (#1487): the street floors' rooms drew again. 2753 once the count
 * skips the shipped city's homes (#1290, #1485), whose flats place no office TVs.
 */
const MANY: TvSample = { seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], stride: 12 };
const MANY_BEFORE = 2753;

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

describe('TVs left on (#1059)', () => {
	it('is 1.5x as common as the break rooms alone, which keep theirs, one TV to a room (#1139)', () => {
		expect(TV_EXTRA_CHANCE).toBeGreaterThan(0);
		const { total, inBreakRooms, doubled } = countTvs(COMMON);
		expect(inBreakRooms).toBe(COMMON_BEFORE);
		expect(total / COMMON_BEFORE).toBeGreaterThanOrEqual(1.4);
		expect(total / COMMON_BEFORE).toBeLessThanOrEqual(1.6);
		expect(doubled).toEqual([]);
	});
});
