import { describe, expect, it } from 'vitest';
import { parseShard, shardOf } from './shard.ts';
import { SHOTS } from './shots.ts';

const shot = (name: string, seconds: number) => ({ name, seconds });

describe('shardOf', () => {
	it('splits the shots so every shot runs exactly once', () => {
		const all = [1, 2, 3].flatMap((i) => shardOf(SHOTS, i, 3).map((s) => s.name));
		expect(all.sort()).toEqual(SHOTS.map((s) => s.name).sort());
	});

	it('gives the slowest shot a shard to itself when it outweighs the rest', () => {
		const shots = [
			shot('deck', 87),
			shot('boost', 39),
			shot('a', 27),
			shot('b', 26),
			shot('c', 23)
		];
		expect(shardOf(shots, 1, 3).map((s) => s.name)).toEqual(['deck']);
	});

	it('balances by measured seconds, not by count', () => {
		const shots = [shot('slow', 60), shot('x', 20), shot('y', 20), shot('z', 20)];
		expect(shardOf(shots, 1, 2).map((s) => s.name)).toEqual(['slow']);
		expect(shardOf(shots, 2, 2).map((s) => s.name)).toEqual(['x', 'y', 'z']);
	});

	it('is the whole list as one shard', () => {
		expect(shardOf(SHOTS, 1, 1)).toEqual(SHOTS);
	});

	it('keeps the 3-way split CI uses close to an even share', () => {
		const seconds = SHOTS.map((s) => s.seconds);
		const total = seconds.reduce((a, b) => a + b, 0);
		const bound = Math.max(Math.max(...seconds), total / 3) + Math.min(...seconds);
		for (const i of [1, 2, 3]) {
			const load = shardOf(SHOTS, i, 3).reduce((t, s) => t + s.seconds, 0);
			expect(load).toBeLessThanOrEqual(bound);
		}
	});
});

describe('parseShard', () => {
	it('reads i/n', () => {
		expect(parseShard('2/3')).toEqual({ index: 2, count: 3 });
	});

	it('refuses anything else', () => {
		for (const bad of ['0/3', '4/3', '3', 'a/b', '1/0'])
			expect(() => parseShard(bad), bad).toThrow();
	});
});
