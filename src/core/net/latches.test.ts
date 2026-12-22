/** The press latches are each seat's own (#2429; the #1942 audit's SIM-7 / SIM-8). */
import { describe, expect, it } from 'vitest';
import { createLatches, latch, replayInput } from './input';
import { record } from './mp/script.checks';

describe('a cleared device drops its own presses only (#2429)', () => {
	it("keeps every other player's press for their step", () => {
		const seats = createLatches();
		latch(seats.of('ada'), record(1, { presses: ['exit'] }));
		latch(seats.of('ben'), record(1, { presses: ['drop'] }));
		seats.clear('ben');
		expect([...seats.of('ada').pending]).toEqual(['exit']);
		expect([...seats.of('ben').pending]).toEqual([]);
		expect(replayInput(seats.of('ada'), record(2)).exit?.()).toBe(true);
	});

	it("never gives one player's press to another's step", () => {
		const seats = createLatches();
		latch(seats.of('ada'), record(1, { presses: ['missile'] }));
		expect(replayInput(seats.of('ben'), record(1)).missile?.()).toBe(false);
	});
});
