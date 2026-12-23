// stepWorld's budget (#2429, written first; multiplayer spec section 11 rule 6).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../../src/core/loop.ts';
import { judgeWorld, measureWorld, type WorldBudget } from './stepWorld.ts';

const budget: WorldBudget = { msPerTick: { 1: 1, 8: 6 }, heapWorld: 1e7, note: '' };

describe("stepWorld's budget (#2429)", () => {
	it('fails past twice the stored tick, for 1 player and for 8, and names which', () => {
		expect(judgeWorld({ msPerTick: { 1: 1.9, 8: 11 } }, budget)).toEqual([]);
		const over = judgeWorld({ msPerTick: { 1: 2.1, 8: 11 } }, budget);
		expect(over).toHaveLength(1);
		expect(over[0]).toMatch(/2\.1 ms a tick for 1 player.*1 ms/);
		expect(judgeWorld({ msPerTick: { 1: 1, 8: 13 } }, budget)[0]).toMatch(/for 8 players/);
	});

	it('measures a real world of scripted players, and has a figure stored for 1 and for 8', () => {
		const eight = measureWorld(8, 5);
		expect(eight.ms).toBeGreaterThan(0);
		expect(eight.clock).toBeCloseTo(5 * STEP_MS, 6);
		const file = new URL('./step-world.json', import.meta.url);
		expect(existsSync(file)).toBe(true);
		const stored = JSON.parse(readFileSync(file, 'utf8')) as WorldBudget;
		expect(stored.msPerTick[1]).toBeGreaterThan(0);
		expect(stored.msPerTick[8]).toBeGreaterThan(0);
	});
});
