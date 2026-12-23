// The slower cases of billboard.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { missMacross } from './billboard';
import { cityLayout } from './layout';
import { SEEDS, city } from './billboard.checks';

describe('the Miss Macross billboard (#271)', () => {
	it('stands on every city, exactly one, and the same for the same seed', () => {
		for (const seed of SEEDS) {
			const layout = city(seed);
			const a = missMacross(layout);
			expect(a.billboard, `seed ${seed}`).not.toBeNull();
			expect(missMacross(cityLayout(seed))).toEqual(a);
		}
	});
});
