// The Cyclone's armour jumping onto every house of many towns (#3299): armourJump.test.ts is the sample.
import { describe, expect, it } from 'vitest';
import {
	checkFolds,
	checkLeaves,
	checkNoWayOff,
	checkOpened,
	checkRoofs,
	openingOf,
	topsOf
} from './armourJump.checks';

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

describe('folded anywhere on the way, it is somewhere sane (#3299)', () => {
	for (const seed of [2, 5, 11])
		it(`seed ${seed}`, () => checkFolds(seed, () => true, [5, 30, 55, 80, 105]), 300_000);
	it(
		'seed 5, at four moments more',
		() => checkFolds(5, (b, i) => i < 6 || !!openingOf(b), [10, 45, 80, 110]),
		60_000
	);
});

describe('in and out of every home with its roof open (#2912)', () => {
	for (const seed of [1, 2, 3, 5, 6, 10, 11])
		it(`seed ${seed}`, () => {
			const homes = checkOpened(seed);
			if (seed === 5) expect(homes).toBe(6);
		}, 180_000);
});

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
