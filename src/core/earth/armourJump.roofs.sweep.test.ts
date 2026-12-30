// The Cyclone's armour jumping onto every house of many towns, and through the open roofs (#3299): armourJump.test.ts is the sample, and armourJump.*.sweep.test.ts the many, side by side (#3815).
import { describe, expect, it } from 'vitest';
import { checkOpened, checkRoofs } from './armourJump.checks';

describe('up onto every roof there is (#3299)', () => {
	const seen = new Set<string>();
	for (const seed of [1, 2, 3, 5, 7, 11])
		it(`seed ${seed}`, () => {
			for (const kind of checkRoofs(seed).keys()) seen.add(kind);
		}, 180_000);
	it('has met every height with every kind of roof', () => {
		for (const kind of ['1 flat', '1 parapet'].concat(
			[2, 3].flatMap((n) => ['flat', 'parapet', 'slanted'].map((k) => `${n} ${k}`))
		))
			expect([...seen], kind).toContain(kind);
	});
});

describe('in and out of every home with its roof open (#2912)', () => {
	for (const seed of [1, 2, 3, 5, 6, 10, 11])
		it(`seed ${seed}`, () => {
			const homes = checkOpened(seed);
			if (seed === 5) expect(homes).toBe(6);
		}, 180_000);
});
