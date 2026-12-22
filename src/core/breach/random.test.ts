import { describe, expect, it } from 'vitest';
import { seeded } from './random';

describe('seeded', () => {
	it('repeats for a seed, differs between seeds, and stays in [0, 1)', () => {
		const a = seeded(7),
			b = seeded(7),
			c = seeded(8);
		const xs = Array.from({ length: 200 }, () => a());
		expect(Array.from({ length: 200 }, () => b())).toEqual(xs);
		expect(Array.from({ length: 200 }, () => c())).not.toEqual(xs);
		expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
	});
});
