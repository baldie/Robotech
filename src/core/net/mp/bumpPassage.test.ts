/**
 * No bump in the passage (#1773, #2025's review): down the passage each
 * player is in their own hangar instance and unseen by the others, so two
 * pilots on the same depot's stairs never push each other.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../../collision/graze';
import { citySim } from '../../city/simCity';
import { spacyGroundsOf } from './bump';

describe('the bump in the passage (#1773)', () => {
	it(
		'is zero at every point along every passage on the five shot seeds',
		{ timeout: 120_000 },
		() => {
			const bad: string[] = [];
			let seen = 0;
			for (const seed of [1, 5, 6, 9, 10]) {
				const { layout } = citySim(`?cityseed=${seed}`, seed, {
					lowPower: false,
					graze: defaultGrazeTuning
				});
				const weight = spacyGroundsOf(layout);
				for (const h of layout.spacyHangars ?? [])
					for (const v of h.passage?.air ?? [])
						for (let i = 0; i <= 20; i++)
							for (let j = 0; j <= 4; j++) {
								const x = v.x0 + ((v.x1 - v.x0) * i) / 20,
									z = v.z0 + ((v.z1 - v.z0) * j) / 4,
									y = v.y0 + 0.5;
								seen++;
								if (weight(x, y, z) !== 0)
									bad.push(`seed ${seed} depot ${h.building} at ${x.toFixed(1)},${z.toFixed(1)}`);
							}
			}
			expect(seen).toBeGreaterThan(0);
			expect(bad).toEqual([]);
		}
	);
});
