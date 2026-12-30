// The Cyclone's armour come down on every tree, lamp post and water tank of many towns (#3299): armourJump.test.ts is the sample, and armourJump.*.sweep.test.ts the many, side by side (#3815).
import { describe, expect, it } from 'vitest';
import { checkLeaves, checkNoWayOff, topsOf } from './armourJump.checks';

describe('safe on no tree, lamp post or water tank, on its feet or its wheels (#3387)', () => {
	const kinds = new Set<string>();
	let widest = 0;
	for (const seed of [1, 2, 3, 5, 6, 7, 10, 11, 19])
		it(`seed ${seed}`, () => {
			for (const top of topsOf(seed)) {
				const { kind, size } = top.p;
				kinds.add(kind);
				checkLeaves(seed, top);
				if (kind !== 'tank' && kind !== 'stilt') continue;
				widest = Math.max(widest, size);
				checkNoWayOff(seed, top);
			}
		}, 180_000);
	it('has met each of them, and a tank near the widest there is', () => {
		for (const kind of ['tree', 'lamp', 'tank']) expect([...kinds], kind).toContain(kind);
		expect(widest).toBeGreaterThan(1.2);
	});
});
