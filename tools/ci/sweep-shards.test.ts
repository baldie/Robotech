import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
	dealShards,
	FIRST_SHARD_EXTRA_SECONDS,
	QUICK_SECONDS,
	SWEEP_SECONDS
} from './sweep-shards';

const files = [
	...Object.keys(SWEEP_SECONDS),
	...Array.from({ length: 107 }, (_, i) => `src/new/${i}.sweep.test.ts`)
];
const seconds = (shard: string[]) => shard.reduce((sum, f) => sum + (SWEEP_SECONDS[f] ?? 6), 0);

describe('the sweep shards (#2752)', () => {
	it('puts every file in exactly one shard', () => {
		for (const count of [1, 2, 3, 5])
			expect(dealShards(files, count).flat().sort(), `${count} shards`).toEqual([...files].sort());
	});

	it('deals the same whatever order the files come in', () => {
		expect(dealShards([...files].reverse(), 3)).toEqual(dealShards(files, 3));
	});

	it('gives each shard an even share of the cost', () => {
		const totals = dealShards(files, 3).map(seconds);
		expect(Math.max(...totals)).toBeLessThan(Math.min(...totals) * 1.05);
	});

	it('leaves a shard empty when a small change has fewer files than shards', () => {
		expect(dealShards(['a.sweep.test.ts'], 3)).toEqual([['a.sweep.test.ts'], [], []]);
	});
});

describe('the quick test shards (#3680)', () => {
	const quick = [
		...Object.keys(QUICK_SECONDS),
		...Array.from({ length: 1169 }, (_, i) => `src/new/${i}.test.ts`)
	];
	const cost = (f: string) => QUICK_SECONDS[f] ?? 1;

	it('lists real, costly quick test files', () => {
		expect(Object.keys(QUICK_SECONDS).length).toBeGreaterThan(100);
		for (const file of Object.keys(QUICK_SECONDS)) expect(existsSync(file), file).toBe(true);
	});

	it('puts every file in exactly one shard', () => {
		for (const count of [1, 2, 3])
			expect(dealShards(quick, count).flat().sort(), `${count} shards`).toEqual([...quick].sort());
	});

	it('gives shard 1 less of the tests, for the checks it also runs', () => {
		const [one, two] = dealShards(quick, 2).map((shard) => shard.reduce((n, f) => n + cost(f), 0));
		expect(two! - one!).toBeGreaterThan(FIRST_SHARD_EXTRA_SECONDS * 0.9);
		expect(Math.abs(one! + FIRST_SHARD_EXTRA_SECONDS - two!)).toBeLessThan(5);
	});

	it('leaves the sweep deal alone: no head start when a sweep is among the files', () => {
		const [a, b] = dealShards(['x.sweep.test.ts', 'y.sweep.test.ts'], 2);
		expect([a, b]).toEqual([['x.sweep.test.ts'], ['y.sweep.test.ts']]);
	});
});
