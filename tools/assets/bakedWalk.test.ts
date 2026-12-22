import { describe, expect, it } from 'vitest';
import { PREFAB_IDS } from '../../src/core/city/kits';
import { checkFloors, checkRamps, checkWalls, prefabIn } from './bakedWalk.checks';

// The pre-built buildings walked as they are drawn (#1525, David's A on #1506):
// seed 2's city, every kind, on the fixed tick through the game's own foot world,
// held to the model (never to the building's own parts). More cities:
// bakedWalk.sweep.test.ts (#472).
describe("pre-built buildings are walked as drawn: seed 2's city (#1525)", () => {
	it('walks up every prefab ramp', async () => {
		const bad: string[] = [];
		let ramps = 0;
		for (const kind of PREFAB_IDS) ramps += checkRamps(await prefabIn(2, kind), bad);
		// The parking garage's two, one a storey.
		expect(ramps).toBeGreaterThanOrEqual(2);
		expect(bad).toEqual([]);
	}, 30_000);

	it("can't pass through any prefab wall, and stops at it", async () => {
		const bad: string[] = [];
		for (const kind of PREFAB_IDS) {
			const held = checkWalls(await prefabIn(2, kind), bad);
			expect(held, kind).toBeGreaterThan(0);
		}
		expect(bad).toEqual([]);
	}, 30_000);

	it('stands on every deck and floor', async () => {
		const bad: string[] = [];
		for (const kind of PREFAB_IDS) {
			const held = checkFloors(await prefabIn(2, kind), bad);
			expect(held, kind).toBeGreaterThan(0);
		}
		expect(bad).toEqual([]);
	}, 30_000);
});
