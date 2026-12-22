import { describe, expect, it } from 'vitest';
import { DOORS_HOLD_MS, DOORS_MS, doorsClosed, doorsSealed } from './doors';
import { ARRIVAL_STALL_MS, arrivalStalled, endingVisual } from './sequencer';

describe('the doors closing behind the craft', () => {
	it('slide shut over DOORS_MS from the crossing, without jumping', () => {
		expect(doorsClosed(0)).toBe(0);
		expect(doorsClosed(DOORS_MS)).toBe(1);
		expect(doorsClosed(DOORS_MS * 3)).toBe(1);
		let last = 0;
		for (let ms = 0; ms <= DOORS_MS; ms += 1000 / 60) {
			const now = doorsClosed(ms);
			expect(now).toBeGreaterThanOrEqual(last);
			expect(now - last).toBeLessThan(0.05);
			last = now;
		}
	});

	it('seal once, on the step they meet', () => {
		expect(doorsSealed(null, 0)).toBe(false);
		expect(doorsSealed(DOORS_MS - 10, DOORS_MS + 6)).toBe(true);
		expect(doorsSealed(DOORS_MS + 6, DOORS_MS + 22)).toBe(false);
		expect(doorsSealed(null, DOORS_MS + 6)).toBe(false);
	});
});

describe('the ending with the doors', () => {
	it('has no flash, and waits for the doors before the black and the replay', () => {
		for (let ms = 0; ms <= DOORS_MS; ms += 50) {
			const visual = endingVisual(ms, true);
			expect(visual.flash).toBe(0);
			expect(visual.black).toBe(0);
			expect(visual.prompt).toBe(false);
		}
		expect(endingVisual(DOORS_MS + 2000, true).black).toBe(1);
		expect(endingVisual(DOORS_MS + 2000, true).prompt).toBe(true);
	});

	it('leaves the ending without the doors as it was', () => {
		for (const ms of [0, 30, 100, 300, 500, 1199, 1200, 2000]) {
			expect(endingVisual(ms, false)).toEqual(endingVisual(ms));
		}
	});
});

describe('the ending holding its black for the city (#215, #904)', () => {
	const shut = DOORS_MS + DOORS_HOLD_MS;

	it('never offers the replay to an arriving run without the doors before the stall time', () => {
		for (let ms = 0; ms < ARRIVAL_STALL_MS; ms += 250) {
			expect(endingVisual(ms, false, true).prompt).toBe(false);
		}
		expect(endingVisual(ARRIVAL_STALL_MS, false, true).prompt).toBe(true);
		// The black still comes down over the city's load.
		expect(endingVisual(2000, false, true).black).toBe(1);
	});

	it('never offers it to an arriving run with the doors before the stall time', () => {
		for (let ms = 0; ms < shut + ARRIVAL_STALL_MS; ms += 250) {
			expect(endingVisual(ms, true, true).prompt).toBe(false);
		}
		expect(endingVisual(shut + ARRIVAL_STALL_MS, true, true).prompt).toBe(true);
	});

	it('gives a slow load far longer than the 12 s that cut the city off (#904)', () => {
		expect(ARRIVAL_STALL_MS).toBeGreaterThanOrEqual(30_000);
		expect(arrivalStalled(shut + 12_000, true)).toBe(false);
		expect(arrivalStalled(shut + ARRIVAL_STALL_MS, true)).toBe(true);
		expect(arrivalStalled(ARRIVAL_STALL_MS - 1, false)).toBe(false);
		expect(arrivalStalled(ARRIVAL_STALL_MS, false)).toBe(true);
	});

	it('offers the replay soon after a run that gave up on the city', () => {
		expect(endingVisual(shut + 1000, true, false).prompt).toBe(true);
		expect(endingVisual(1200, false, false).prompt).toBe(true);
	});
});
