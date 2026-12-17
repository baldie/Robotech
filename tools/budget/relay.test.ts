// The relay's budget (#1799, written first).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { judgeRelay, measureRelay, RELAY_SLACK, type RelayBudget } from './relay.ts';

const budget: RelayBudget = { seats: 8, msPerTick: 0.01, heapRoom: 1e5, heapRooms: 8e5, note: '' };

describe('the relay budget (#1799)', () => {
	it('fails only past twice the stored tick, and never on the heap, which is recorded', () => {
		expect(RELAY_SLACK).toBe(2);
		expect(judgeRelay({ msPerTick: 0.019, heapRoom: 9e9, heapRooms: 9e9 }, budget)).toEqual([]);
		const over = judgeRelay({ msPerTick: 0.021, heapRoom: 1, heapRooms: 1 }, budget);
		expect(over).toHaveLength(1);
		expect(over[0]).toMatch(/0\.021 ms a tick.*0\.01/);
	});

	it('measures a real room: 8 seats ticked take some time, and a stored budget exists for 8 seats', () => {
		expect(measureRelay(8, 60)).toBeGreaterThan(0);
		const file = new URL('./relay.json', import.meta.url);
		expect(existsSync(file)).toBe(true);
		const stored = JSON.parse(readFileSync(file, 'utf8')) as RelayBudget;
		expect(stored.seats).toBe(8);
		expect(stored.msPerTick).toBeGreaterThan(0);
	});
});
