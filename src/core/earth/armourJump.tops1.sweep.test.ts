// The Cyclone's armour come down on every tree, lamp post and water tank of many towns (#3299): armourJump.test.ts is the sample, and armourJump.*.sweep.test.ts the many, side by side (#3815). Towns 1, 2 and 3 (#4032).
import { describe, expect, it } from 'vitest';
import { checkTops, TOP_TOWNS, topsOf } from './armourJump.checks';

describe('safe on no tree, lamp post or water tank, on its feet or its wheels (#3387)', () => {
	for (const seed of TOP_TOWNS[0]) it(`seed ${seed}`, () => checkTops(seed), 180_000);
	it('has met each of them, and a tank near the widest there is', () => {
		const tops = TOP_TOWNS[0].flatMap((seed) => topsOf(seed).map(({ p }) => p));
		for (const kind of ['tree', 'lamp', 'tank']) expect(tops.map((p) => p.kind)).toContain(kind);
		const tanks = tops.filter(({ kind }) => kind === 'tank' || kind === 'stilt');
		expect(Math.max(...tanks.map(({ size }) => size))).toBeGreaterThan(1.2);
	});
});
