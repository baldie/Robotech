import { describe, expect, it } from 'vitest';

import { dealShards, SWEEP_SECONDS } from './sweep-shards';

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
